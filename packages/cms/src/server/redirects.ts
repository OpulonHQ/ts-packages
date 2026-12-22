import {
  Audit,
  Background,
  CachePurge,
  CachePurger,
  ContentLocales,
  diffFields,
  requirePermission,
  withTransaction,
} from '@opulonjs/core'
import { Context, Effect, Layer, Option, Schema } from 'effect'
import type { Forbidden } from 'effect/http-api/HttpApiError'
import { SqlClient } from 'effect/sql/SqlClient'
import {
  CmsConflict,
  CmsInvalid,
  CmsNotFound,
  type Redirect,
  type RedirectImportResult,
  type RedirectInput,
  redirectImportLimits,
  RedirectStatus,
} from '../api.ts'
import { cacheTags } from './cache.ts'
import { parseCsv } from './csv.ts'
import { maxPathLength, uuid } from '../document-rules.ts'

/** Starts with one `/` (not `//`); no whitespace, control characters, `\`, query or fragment. */
const pathPattern = /^\/(?!\/)[^\s?#\\\p{Cc}]*$/u

/**
 * The canonical form of a decoded path, as the Read API's `resolve` passes it: dot segments
 * resolved (never above the root), empty segments (repeated or trailing slashes) dropped.
 * Undefined when it is not a locale-relative path.
 */
export const canonicalPath = (path: string) => {
  if (!pathPattern.test(path)) return undefined
  const segments: Array<string> = []
  for (const segment of path.split('/'))
    if (segment === '..') segments.pop()
    else if (segment !== '' && segment !== '.') segments.push(segment)
  return `/${segments.join('/')}`
}

/**
 * The form redirect paths are stored and compared in, from what an editor writes (a URL path):
 * trimmed, percent-escapes decoded once (`/caf%C3%A9` is `/café`, as `resolve` decodes request
 * paths), then canonical (`/a//b/../c/` is `/a/c`). Undefined when it is not a path.
 */
export const redirectPath = (raw: string) => {
  let decoded: string
  try {
    decoded = decodeURIComponent(raw.trim())
  } catch {
    return undefined
  }
  return decoded.length > maxPathLength ? undefined : canonicalPath(decoded)
}

export const splitTarget = (to: string): { path: string; query: string | undefined } => {
  const at = to.indexOf('?')
  return at === -1
    ? { path: to, query: undefined }
    : { path: to.slice(0, at), query: to.slice(at + 1) }
}

export const withQuery = (path: string, query: string | undefined) =>
  query === undefined ? path : `${path}?${query}`

const badQuery = /^$|[\s#\\\p{Cc}]/u

const withFallbackQuery = (target: string, fallback: string) =>
  target.includes('?') ? target : withQuery(target, splitTarget(fallback).query)

const notAPath = (raw: string) =>
  `"${raw.slice(0, 200)}" is not a path: it must start with "/" and have no spaces, "#" or "\\" ` +
  `(at most ${maxPathLength} characters). Only a target may have a query: "?" and at least one ` +
  `character after its path.`

/**
 * A prefix rule (`/blog/*`) is stored as its prefix with the trailing slash (`/blog/`), which no
 * canonical path has. A stored literal `/blog/*`, accepted before prefix rules, stays exact.
 */
const isPrefix = (from: string) => from.length > 1 && from.endsWith('/')
const shownFrom = (from: string) => (isPrefix(from) ? `${from}*` : from)

const misplacedStar = (from: string, to: string) =>
  `"${from}" → "${to}": a "*" may only be the whole last part of a path, as in "/blog/*". A target ` +
  `may end in "/*" only when its source does, and a source needs a path before it.`

/** The stored `from` of every rule that can match a canonical path: itself, then its prefixes. */
const matching = (path: string) => {
  const froms = [path]
  for (let at = path.lastIndexOf('/'); at > 0; at = path.lastIndexOf('/', at - 1))
    froms.push(path.slice(0, at + 1))
  return froms
}

type Paths = { readonly from: string; readonly to: string }
const keepsRest = ({ from, to }: Paths) => isPrefix(from) && splitTarget(to).path.endsWith('/*')

/** Where a matching rule sends `path`: a target ending in `/*` receives the rest of it. */
const targetFor = (rule: Paths, path: string) => {
  if (!keepsRest(rule)) return rule.to
  const target = splitTarget(rule.to)
  return withQuery(target.path.slice(0, -1) + path.slice(rule.from.length), target.query)
}

/** Browsers stop following redirects after this many. */
const maxHops = 20

interface Rule {
  readonly id: string
  readonly locale: string
  /** As stored: see `isPrefix`. */
  readonly from: string
  readonly to: string
  readonly status: RedirectStatus
  readonly auto: boolean
  readonly createdAt: Date
  readonly updatedAt: Date
}

const Row = Schema.Struct({
  id: Schema.String,
  locale: Schema.String,
  from_path: Schema.String,
  to_path: Schema.String,
  status: RedirectStatus,
  auto: Schema.Boolean,
  created_at: Schema.Date,
  updated_at: Schema.Date,
})
const decodeRows = Schema.decodeUnknownEffect(Schema.Array(Row))
const columns = 'id, locale, from_path, to_path, status, auto, created_at, updated_at'

const toRedirect = (rule: Rule): Redirect => ({
  id: rule.id,
  locale: rule.locale,
  from: shownFrom(rule.from),
  to: rule.to,
  status: rule.status,
  auto: rule.auto,
  createdAt: rule.createdAt.toISOString(),
  updatedAt: rule.updatedAt.toISOString(),
})
const subject = (rule: Rule) => ({ type: 'redirect', id: rule.id, label: shownFrom(rule.from) })
const conflict = (reason: CmsConflict['reason'], message: string) =>
  new CmsConflict({ reason, message })
const key = (locale: string, path: string) => `${locale}\n${path}`

/**
 * The redirects of some locales in memory. Exact ones are kept flat: every write that would make
 * a chain of them points the chain's start straight at its end. Writes that would loop, repeat a
 * `from` path, shadow a published path or leave a target longer than `maxPathLength` are refused.
 * `changes()` lists what to write back.
 */
const plan = (rows: ReadonlyArray<Rule>, published: ReadonlySet<string>) => {
  const original = new Map(rows.map((r) => [r.id, r]))
  const rules = new Map(rows.map((r) => [key(r.locale, r.from), r]))
  const now = new Date()
  /**
   * Whether `rule` would open an endless walk. Follows every rule that matches, not only the one
   * that wins, and no published page: deleting a redirect or a page later cannot open a loop.
   */
  const loops = (rule: Pick<Rule, 'locale' | 'from' | 'to'>) => {
    const { locale } = rule
    const at = (from: string) => (from === rule.from ? rule : rules.get(key(locale, from)))
    const endless = (to: string) => {
      let paths = new Set([splitTarget(to).path])
      for (let hop = 0; hop < maxHops && paths.size > 0; hop++)
        paths = new Set(
          [...paths].flatMap((path) =>
            matching(path).flatMap((from) => {
              const next = at(from)
              return next ? [splitTarget(targetFor(next, path)).path] : []
            }),
          ),
        )
      return paths.size > 0
    }
    // Every loop through a fixed target passes that target; one through a target that keeps the
    // rest may show only from another rule's target.
    return (
      endless(rule.to) ||
      (keepsRest(rule) && [...rules.values()].some((r) => r.locale === locale && endless(r.to)))
    )
  }
  return {
    get: (locale: string, from: string) => rules.get(key(locale, from)),
    byId: (id: string) => [...rules.values()].find((r) => r.id === id),
    remove: (rule: Rule) => rules.delete(key(rule.locale, rule.from)),
    /** Adds or replaces (same id, same from) a redirect; checks everything before mutating. */
    put: (rule: Omit<Rule, 'createdAt' | 'updatedAt'>): CmsConflict | Rule => {
      const { locale, from, to } = rule
      if (from === splitTarget(to).path)
        return conflict('redirect_loop', `A redirect from "${from}" to itself would loop.`)
      if (published.has(key(locale, from)))
        return conflict('path_taken', `"${from}" is the path of a published page.`)
      const existing = rules.get(key(locale, from))
      if (existing && existing.id !== rule.id)
        return conflict(
          'redirect_taken',
          `"${shownFrom(from)}" already redirects to "${existing.to}".`,
        )
      // `to` may itself be redirected (one hop at most, as exact redirects are flat).
      const next = isPrefix(from) ? undefined : rules.get(key(locale, splitTarget(to).path))?.to
      const target = next === undefined ? to : withFallbackQuery(next, to)
      if (splitTarget(target).path === from)
        return conflict('redirect_loop', `"${from}" → "${to}" would loop back to "${from}".`)
      // ponytail: linear scan per write; index rules by target if imports grow past ~10k.
      const repointed = [...rules.values()]
        .filter((r) => r.locale === locale && !isPrefix(r.from) && splitTarget(r.to).path === from)
        .map((r) => ({ ...r, to: withFallbackQuery(target, r.to), updatedAt: now }))
      const long = [{ from, to: target }, ...repointed].find((r) => r.to.length > maxPathLength)
      if (long)
        return conflict(
          'redirect_too_long',
          `"${shownFrom(long.from)}" would redirect to a target longer than ${maxPathLength} characters.`,
        )
      if (loops({ ...rule, to: target }))
        return conflict(
          'redirect_loop',
          `"${shownFrom(from)}" → "${to}" would loop through a prefix redirect.`,
        )
      for (const r of repointed) rules.set(key(locale, r.from), r)
      const written: Rule = {
        ...rule,
        to: target,
        createdAt: original.get(rule.id)?.createdAt ?? now,
        updatedAt: now,
      }
      rules.set(key(locale, from), written)
      return written
    },
    /** Ids to delete (removed or rewritten) and rules to insert (new or rewritten). */
    changes: () => {
      const final = new Map([...rules.values()].map((r) => [r.id, r]))
      const insert = [...final.values()].filter((r) => original.get(r.id) !== r)
      const drop = [...original.keys()].filter((id) => final.get(id) !== original.get(id))
      return { drop, insert }
    },
  }
}
type Plan = ReturnType<typeof plan>

type Failure = Forbidden | CmsInvalid | CmsConflict
type Refusal = { message: string; reason?: 'not_a_path'; value?: string }

/**
 * Exact and prefix redirects per content locale (TSPACK-11 decision 10). Editor methods check the
 * actor's permission; `lookup` is the public read the Read API's `resolve` uses, and
 * `pathsChanged` is called by publishing inside its transaction.
 */
export class Redirects extends Context.Service<
  Redirects,
  {
    /**
     * The redirect for a decoded, locale-relative request path (compared in canonical form:
     * dot segments, repeated and trailing slashes ignored), if any. An exact redirect wins over
     * a prefix one, a longer prefix over a shorter one.
     */
    readonly lookup: (
      locale: string,
      path: string,
    ) => Effect.Effect<Option.Option<{ readonly to: string; readonly status: RedirectStatus }>>
    readonly list: () => Effect.Effect<{ rows: ReadonlyArray<Redirect>; total: number }, Forbidden>
    readonly create: (input: RedirectInput) => Effect.Effect<Redirect, Failure>
    readonly update: (
      id: string,
      input: RedirectInput,
    ) => Effect.Effect<Redirect, Failure | CmsNotFound>
    readonly remove: (id: string) => Effect.Effect<void, Forbidden | CmsNotFound>
    /** Parses and applies a CSV file with a `from,to[,status][,locale]` header row. */
    readonly importCsv: (csv: string) => Effect.Effect<RedirectImportResult, Forbidden | CmsInvalid>
    /**
     * A document's published paths changed from `before` to `after` (one per locale): its
     * old paths redirect (301) to the new ones, and redirects from its new paths are dropped,
     * as the document now answers there. Run inside the publishing transaction, after
     * `cms.path` holds the new paths. No permission check: the caller holds its own.
     */
    readonly pathsChanged: (
      documentId: string,
      before: ReadonlyArray<{ readonly locale: string; readonly path: string }>,
      after: ReadonlyArray<{ readonly locale: string; readonly path: string }>,
    ) => Effect.Effect<void, CmsConflict>
  }
>()('@opulonjs/cms/Redirects') {
  static readonly layer = Layer.effect(
    Redirects,
    Effect.gen(function* () {
      const sql = yield* SqlClient
      const locales = yield* ContentLocales
      const defaultLocale = locales[0]!
      // Cached redirect and not-found answers carry `cms:routes`.
      const purge = CachePurge.afterCommit([cacheTags.routes]).pipe(
        Effect.provideService(Background, yield* Background),
        Effect.provideService(CachePurger, yield* CachePurger),
      )

      /** Loads the redirects and published paths of `of` under a lock that serializes
       *  redirect writers, so the flat-set checks see every concurrent write. */
      const load = (of: ReadonlyArray<string>) =>
        Effect.gen(function* () {
          yield* sql`lock table cms.redirect in share row exclusive mode`
          const rows = yield* decodeRows(
            yield* sql`select ${sql.literal(columns)} from cms.redirect
              where locale in ${sql.in(of)}`,
          )
          const paths = yield* sql<{ locale: string; path: string }>`
            select locale, path from cms.path where locale in ${sql.in(of)}`
          return plan(
            rows.map((r) => ({
              id: r.id,
              locale: r.locale,
              from: r.from_path,
              to: r.to_path,
              status: r.status,
              auto: r.auto,
              createdAt: r.created_at,
              updatedAt: r.updated_at,
            })),
            new Set(paths.map((p) => key(p.locale, p.path))),
          )
        })

      const write = (p: Plan) =>
        Effect.gen(function* () {
          const { drop, insert } = p.changes()
          if (drop.length + insert.length > 0) yield* purge
          if (drop.length > 0) yield* sql`delete from cms.redirect where id in ${sql.in(drop)}`
          for (let i = 0; i < insert.length; i += 1000)
            yield* sql`insert into cms.redirect ${sql.insert(
              insert.slice(i, i + 1000).map((r) => ({
                id: r.id,
                locale: r.locale,
                from_path: r.from,
                to_path: r.to,
                status: r.status,
                auto: r.auto,
                created_at: r.createdAt,
                updated_at: r.updatedAt,
              })),
            )}`
        })

      /**
       * `raw` as a redirect path of `locale`, identified as the Read API's `resolve` does, or why
       * it is not one. In the default locale, resolve redirects its own prefix away (`/en/x` is
       * `/x`) and answers other locales under theirs, so a `from` there would never be reached
       * (a `to` there is a cross-locale target).
       */
      const localePath = (
        locale: string,
        raw: string,
        side: 'from' | 'to',
      ): { path: string } | Refusal => {
        const written =
          side === 'to' ? splitTarget(raw.trim()) : { path: raw.trim(), query: undefined }
        const { query } = written
        const path = redirectPath(written.path)
        if (
          path === undefined ||
          (query !== undefined && badQuery.test(query)) ||
          withQuery(path, query).length > maxPathLength
        )
          return { message: notAPath(raw), reason: 'not_a_path', value: raw.slice(0, 200) }
        const first = path.split('/')[1]!
        if (locale !== defaultLocale || !locales.includes(first))
          return { path: withQuery(path, query) }
        if (first === defaultLocale) {
          // Dropped once only: what remains under a locale prefix (`/en/en/x`, `/en/it/x`)
          // resolves elsewhere and could loop back.
          const rest = path.slice(first.length + 1) || '/'
          const next = rest.split('/')[1]!
          return locales.includes(next)
            ? { message: `"${path}" has another locale prefix after "/${first}".` }
            : { path: withQuery(rest, query) }
        }
        return side === 'to'
          ? { path: withQuery(path, query) }
          : { message: `"${path}" starts with "/${first}", the prefix of ${first} pages.` }
      }

      /** Both paths of a redirect, `from` as stored, or why they are refused. */
      const rulePaths = (locale: string, raw: Paths) => {
        const from = localePath(locale, raw.from, 'from')
        if ('message' in from) return from
        const to = localePath(locale, raw.to, 'to')
        if ('message' in to) return to
        const prefix = /^(.+\/)\*$/.exec(from.path)?.[1]
        const target = splitTarget(to.path).path
        const allowed = prefix === undefined ? target : target.replace(/\/\*$/, '')
        return `${prefix ?? from.path}${allowed}`.includes('*')
          ? { message: misplacedStar(from.path, to.path) }
          : { from: prefix ?? from.path, to: to.path }
      }

      const validate = (input: RedirectInput) =>
        Effect.gen(function* () {
          if (!locales.includes(input.locale))
            return yield* new CmsInvalid({ message: `"${input.locale}" is not a content locale.` })
          const paths = rulePaths(input.locale, input)
          if ('message' in paths) return yield* new CmsInvalid(paths)
          return { locale: input.locale, ...paths, status: input.status }
        })

      const find = (p: Plan, id: string) => {
        const rule = uuid.test(id) ? p.byId(id) : undefined
        return rule ? Effect.succeed(rule) : Effect.fail(new CmsNotFound({ id }))
      }
      const applied = (result: CmsConflict | Rule) =>
        result instanceof CmsConflict ? Effect.fail(result) : Effect.succeed(result)

      const withSql = Effect.provideService(SqlClient, sql)

      return {
        lookup: Effect.fn('Redirects.lookup')(
          function* (locale: string, path: string) {
            // Already decoded by the caller: canonical only, never decoded twice.
            const canonical = canonicalPath(path)
            if (canonical === undefined) return Option.none()
            const [rule] = yield* sql<{ from: string; to: string; status: RedirectStatus }>`
              select from_path as "from", to_path as "to", status from cms.redirect
              where locale = ${locale} and from_path in ${sql.in(matching(canonical))}
              order by length(from_path) desc limit 1`
            if (!rule) return Option.none()
            const to = targetFor(rule, canonical)
            return keepsRest(rule) && to.length > maxPathLength
              ? Option.none()
              : Option.some({ to, status: rule.status })
          },
          Effect.catchTag('SqlError', Effect.die),
          withSql,
        ),

        list: Effect.fn('Redirects.list')(
          function* () {
            yield* requirePermission('cms.redirects.view')
            const rows = yield* decodeRows(
              yield* sql`select ${sql.literal(columns)} from cms.redirect
                order by locale, from_path`,
            )
            const redirects = rows.map((r) =>
              toRedirect({
                ...r,
                from: r.from_path,
                to: r.to_path,
                createdAt: r.created_at,
                updatedAt: r.updated_at,
              }),
            )
            return { rows: redirects, total: redirects.length }
          },
          Effect.catchTags({ SqlError: Effect.die, SchemaError: Effect.die }),
          withSql,
        ),

        create: Effect.fn('Redirects.create')(
          function* (input: RedirectInput) {
            yield* requirePermission('cms.redirects.edit')
            const valid = yield* validate(input)
            return yield* withTransaction(
              Effect.gen(function* () {
                const p = yield* load([valid.locale])
                const rule = yield* applied(
                  p.put({ ...valid, id: crypto.randomUUID(), auto: false }),
                )
                yield* write(p)
                yield* Audit.record({ action: 'cms.redirect.created', subject: subject(rule) })
                return toRedirect(rule)
              }),
            )
          },
          Effect.catchTags({ SqlError: Effect.die, SchemaError: Effect.die }),
          withSql,
        ),

        update: Effect.fn('Redirects.update')(
          function* (id: string, input: RedirectInput) {
            yield* requirePermission('cms.redirects.edit')
            const valid = yield* validate(input)
            return yield* withTransaction(
              Effect.gen(function* () {
                const p = yield* load(locales)
                const before = yield* find(p, id)
                p.remove(before)
                const rule = yield* applied(p.put({ ...valid, id, auto: before.auto }))
                yield* write(p)
                yield* Audit.record({
                  action: 'cms.redirect.updated',
                  subject: subject(before),
                  changes: diffFields(toRedirect(before), toRedirect(rule), [
                    'locale',
                    'from',
                    'to',
                    'status',
                  ]),
                })
                return toRedirect(rule)
              }),
            )
          },
          Effect.catchTags({ SqlError: Effect.die, SchemaError: Effect.die }),
          withSql,
        ),

        remove: Effect.fn('Redirects.remove')(
          function* (id: string) {
            yield* requirePermission('cms.redirects.edit')
            yield* withTransaction(
              Effect.gen(function* () {
                const p = yield* load(locales)
                const rule = yield* find(p, id)
                p.remove(rule)
                yield* write(p)
                yield* Audit.record({ action: 'cms.redirect.deleted', subject: subject(rule) })
              }),
            )
          },
          Effect.catchTags({ SqlError: Effect.die, SchemaError: Effect.die }),
          withSql,
        ),

        importCsv: Effect.fn('Redirects.importCsv')(
          function* (csv: string) {
            yield* requirePermission('cms.redirects.edit')
            const invalid = (message: string) => new CmsInvalid({ message })
            const rows = parseCsv(csv)
            if (rows === undefined)
              return yield* invalid('The file has a quoted field that is never closed.')
            const header = (rows[0] ?? []).map((h) => h.trim().toLowerCase())
            const column = (name: string) => header.indexOf(name)
            const [from, to, status, locale] = ['from', 'to', 'status', 'locale'].map(column)
            if (from === -1 || to === -1)
              return yield* invalid(
                'The first row must name the columns: "from" and "to", optionally "status" and "locale".',
              )
            const data = rows.slice(1)
            if (data.length > redirectImportLimits.maxRows)
              return yield* invalid(
                `The file has ${data.length} rows; import at most ${redirectImportLimits.maxRows} at a time.`,
              )

            return yield* withTransaction(
              Effect.gen(function* () {
                const p = yield* load(locales)
                const result = {
                  created: 0,
                  skipped: 0,
                  errors: [] as Array<RedirectImportResult['errors'][number]>,
                }
                data.forEach((cells, index) => {
                  const cell = (i: number | undefined) =>
                    i === undefined || i < 0 ? '' : (cells[i] ?? '').trim()
                  const refuse = (refusal: Refusal) =>
                    result.errors.push({ row: index + 2, ...refusal })
                  const fail = (message: string) => refuse({ message })
                  const rowLocale = cell(locale) || defaultLocale
                  const paths = rulePaths(rowLocale, { from: cell(from), to: cell(to) })
                  if ('message' in paths) return refuse(paths)
                  const rawStatus = cell(status) || '301'
                  if (rawStatus !== '301' && rawStatus !== '302')
                    return fail(`The status "${rawStatus.slice(0, 20)}" must be 301 or 302.`)
                  if (!locales.includes(rowLocale))
                    return fail(`"${rowLocale.slice(0, 20)}" is not a content locale.`)
                  if (p.get(rowLocale, paths.from)) {
                    result.skipped++
                    return
                  }
                  const outcome = p.put({
                    id: crypto.randomUUID(),
                    locale: rowLocale,
                    ...paths,
                    status: rawStatus === '302' ? 302 : 301,
                    auto: false,
                  })
                  if (outcome instanceof CmsConflict) return fail(outcome.message)
                  result.created++
                })
                yield* write(p)
                yield* Audit.record({
                  action: 'cms.redirect.imported',
                  context: {
                    created: result.created,
                    skipped: result.skipped,
                    errors: result.errors.length,
                  },
                })
                return result
              }),
            )
          },
          Effect.catchTags({ SqlError: Effect.die, SchemaError: Effect.die }),
          withSql,
        ),

        pathsChanged: Effect.fn('Redirects.pathsChanged')(
          function* (
            documentId: string,
            before: ReadonlyArray<{ readonly locale: string; readonly path: string }>,
            after: ReadonlyArray<{ readonly locale: string; readonly path: string }>,
          ) {
            const touched = [...new Set([...before, ...after].map((l) => l.locale))]
            if (touched.length === 0) return
            const p = yield* load(touched)
            const deleted: Array<Rule> = []
            for (const { locale, path } of after) {
              const shadowed = p.get(locale, path)
              if (shadowed && p.remove(shadowed)) deleted.push(shadowed)
            }
            const created: Array<Rule> = []
            for (const old of before) {
              const next = after.find((a) => a.locale === old.locale)
              if (!next || next.path === old.path) continue
              created.push(
                yield* applied(
                  p.put({
                    id: crypto.randomUUID(),
                    locale: old.locale,
                    from: old.path,
                    to: next.path,
                    status: 301,
                    auto: true,
                  }),
                ),
              )
            }
            if (deleted.length === 0 && created.length === 0) return
            yield* write(p)
            for (const rule of deleted)
              yield* Audit.record({
                action: 'cms.redirect.deleted',
                subject: subject(rule),
                context: { documentId },
              })
            for (const rule of created)
              yield* Audit.record({
                action: 'cms.redirect.created',
                subject: subject(rule),
                context: { documentId },
              })
          },
          Effect.catchTags({ SqlError: Effect.die, SchemaError: Effect.die }),
          withSql,
        ),
      }
    }),
  )
}
