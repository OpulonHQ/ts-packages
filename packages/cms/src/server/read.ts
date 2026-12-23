import { ContentLocales, requirePermission } from '@opulonjs/core'
import { mediaCacheTag } from '@opulonjs/media/api'
import { MediaLibrary, type ResolvedMedia } from '@opulonjs/media/server'
import { Effect, Option, Schema } from 'effect'
import { SqlClient } from 'effect/sql/SqlClient'
import type { Fragment } from 'effect/sql/Statement'
import {
  type Alternate,
  CmsInvalid,
  type CmsDefinitions,
  CmsNotFound,
  type FieldGroup,
  ItemDocument,
  Link,
  MenuDocument,
  PageDocument,
  type PublicData,
  type PublicItems,
  publicPath,
  type PublicSite,
  type ResolveResult,
  SettingsDocument,
  titleFieldOf,
} from '../api.ts'
import { cacheTags } from './cache.ts'
import { uuid } from '../document-rules.ts'
import { availableLocales, listLocale, mapFields, publicData, publicGroup } from '../localize.ts'
import { maxPathLength } from '../document-rules.ts'
import { canonicalPath, Redirects, splitPublicPath, splitTarget, withQuery } from './redirects.ts'
import { imageIds, resolveImages } from './rich-text-images.ts'
import { unrestricted } from './restricted.ts'
import { allLinks, resolveLinks, resolveMenuItems } from './site.ts'
import { fieldSortRule, parseFieldSort } from '../document-rules.ts'
import { documentOrder } from './document-order.ts'
import { itemSearch, parseSearch, searchRule } from './item-search.ts'

/** A Read API answer and its Cache-Tags; without tags it must not be edge-cached. */
export interface Tagged<A> {
  readonly body: A
  readonly tags: ReadonlyArray<string> | null
}

const isLink = Schema.is(Link)

const decodePage = Schema.decodeUnknownSync(PageDocument)
const decodeItem = Schema.decodeUnknownSync(ItemDocument)
const decodeSettings = Schema.decodeUnknownSync(SettingsDocument)
const decodeMenu = Schema.decodeUnknownSync(MenuDocument)

const PublishedRow = Schema.Struct({
  id: Schema.String,
  kind: Schema.Literals(['page', 'item']),
  key: Schema.NullOr(Schema.String),
  published: Schema.Unknown,
  published_at: Schema.Date,
  restricted: Schema.Boolean,
})
const decodePublished = Schema.decodeUnknownSync(Schema.Array(PublishedRow))

const parseSort = (
  group: FieldGroup,
  sort: string,
): { readonly field?: string; readonly direction: 'asc' | 'desc' } | undefined => {
  if (sort === 'newest') return { direction: 'desc' }
  if (sort === 'oldest') return { direction: 'asc' }
  return parseFieldSort(group, sort)
}

export const resolveContent = (
  locale: string,
  contents: ReadonlyArray<{ readonly group: FieldGroup; readonly data: PublicData }>,
  extra: {
    readonly media?: ReadonlyArray<string>
    readonly links?: ReadonlyArray<Link>
    readonly restricted?: boolean
  } = {},
) =>
  Effect.gen(function* () {
    const media = yield* MediaLibrary
    const defaultLocale = (yield* ContentLocales)[0]!
    const localized = contents.map(({ group, data }) => ({
      group,
      data: publicData(group, data, locale, defaultLocale),
    }))
    const mediaIds = [...(extra.media ?? [])]
    const links = [...(extra.links ?? [])]
    for (const { group, data } of localized)
      mapFields(group, data, (field, value) => {
        if (field.kind === 'media' && typeof value === 'string') mediaIds.push(value)
        mediaIds.push(...imageIds(field, value))
        if (field.kind === 'link' && isLink(value)) links.push(value)
      })
    const [resolved, linked] = yield* Effect.all(
      [media.resolve(mediaIds, locale), resolveLinks(links, locale, extra).pipe(Effect.orDie)],
      { concurrency: 'unbounded' },
    )
    const mediaOf = (id: string | null): ResolvedMedia | null =>
      id === null ? null : (resolved.get(id) ?? null)
    return {
      data: localized.map(({ group, data }) =>
        mapFields(group, data, (field, value) =>
          field.kind === 'media' && typeof value === 'string'
            ? mediaOf(value)
            : field.kind === 'link' && isLink(value)
              ? { ...value, href: linked.href(value) }
              : resolveImages(field, value, mediaOf),
        ),
      ),
      media: mediaOf,
      href: linked.href,
      tags: [...linked.tags, ...mediaIds.map(mediaCacheTag)],
    }
  })

/**
 * The Read API (TSPACK-11 §11): published content only, for anyone. Every method answers with
 * the Cache-Tags its body depends on (see `cacheTags`). `restricted` alone is for signed-in staff,
 * and checks the actor's permission itself.
 */
export const makeReader = (definitions: CmsDefinitions) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    const media = yield* MediaLibrary
    const redirects = yield* Redirects
    const locales = yield* ContentLocales
    const defaultLocale = locales[0]!
    const pathOf = (locale: string, path: string) => publicPath(locales, locale, path)
    const alternatesOf = (paths: ReadonlyArray<Alternate>): ReadonlyArray<Alternate> =>
      locales.flatMap((l) => {
        const own = paths.find((p) => p.locale === l)
        return own ? [{ locale: l, path: pathOf(l, own.path) }] : []
      })
    const withSql = Effect.provideService(SqlClient, sql)

    const publicContent: typeof resolveContent = (...args) =>
      resolveContent(...args).pipe(
        withSql,
        Effect.provideService(MediaLibrary, media),
        Effect.provideService(ContentLocales, locales),
      )

    const checkLocale = (requested: string | undefined) =>
      requested === undefined
        ? Effect.succeed(defaultLocale)
        : locales.includes(requested)
          ? Effect.succeed(requested)
          : Effect.fail(new CmsInvalid({ message: `"${requested}" is not a content locale.` }))

    const routes = [cacheTags.all, cacheTags.routes]
    const notFound = (locale: string): Tagged<ResolveResult> => ({
      body: { kind: 'not_found', locale },
      tags: routes,
    })
    // Every redirect stays on the site: one leading `/`, never `//` or `/\` (which browsers read
    // as another host), whatever a stored row holds.
    const redirect = (locale: string, to: string, status: 301 | 302): Tagged<ResolveResult> =>
      /^\/(?![/\\])/.test(to)
        ? { body: { kind: 'redirect', locale, to, status }, tags: routes }
        : notFound(locale)

    const publishedAt = (locale: string, path: string) =>
      sql`select d.id, d.kind, d.key, d.published, d.published_at,
          not ${unrestricted(sql)} as restricted
        from cms.path p join cms.document d on d.id = p.document_id
        where p.locale = ${locale} and p.path = ${path} and d.published is not null`.pipe(
        Effect.map((rows) => decodePublished(rows)[0]),
      )

    const render = (row: typeof PublishedRow.Type, locale: string, path: string) =>
      Effect.gen(function* () {
        const paths = yield* sql<Alternate>`
          select locale, path from cms.path where document_id = ${row.id}`
        const alternates = alternatesOf(paths)
        const common = (
          seo: PageDocument['locales'][string]['seo'],
          image: ResolvedMedia | null,
        ) => ({
          id: row.id,
          locale,
          path: pathOf(locale, path),
          alternates,
          seo: { ...seo, image },
          publishedAt: row.published_at.toISOString(),
        })
        if (row.kind === 'page') {
          const page = decodePage(row.published)
          const seo = page.locales[locale]!.seo
          const sections = page.sections.flatMap((s) => {
            if (s.hidden) return []
            const group = Object.hasOwn(definitions.sections, s.type)
              ? definitions.sections[s.type]
              : undefined
            // A section type the host removed is not rendered.
            return group ? [{ section: s, group }] : []
          })
          const content = yield* publicContent(
            locale,
            sections.map(({ section, group }) => ({ group, data: section.data })),
            { media: seo.image === null ? [] : [seo.image], restricted: row.restricted },
          )
          return Option.some<Tagged<ResolveResult>>({
            body: {
              kind: 'page',
              ...common(seo, content.media(seo.image)),
              systemKey: row.key,
              sections: sections.map(({ section }, i) => ({
                id: section.id,
                type: section.type,
                data: content.data[i]!,
              })),
            },
            tags: [cacheTags.all, cacheTags.page(row.id), ...content.tags],
          })
        }
        const collection =
          row.key !== null && Object.hasOwn(definitions.collections, row.key)
            ? definitions.collections[row.key]
            : undefined
        if (!collection) return Option.none()
        const item = decodeItem(row.published)
        const seo = item.locales[locale]!.seo
        const content = yield* publicContent(locale, [{ group: collection, data: item.data }], {
          media: seo.image === null ? [] : [seo.image],
        })
        return Option.some<Tagged<ResolveResult>>({
          body: {
            kind: 'item',
            ...common(seo, content.media(seo.image)),
            collection: row.key!,
            data: content.data[0]!,
          },
          tags: [cacheTags.all, cacheTags.item(row.id), ...content.tags],
        })
      })

    const locate = (raw: string) => {
      let decoded: string
      try {
        decoded = decodeURIComponent(raw)
      } catch {
        return { answer: notFound(defaultLocale) }
      }
      // Only site paths (the redirects' rules: no `//`, `\`, control characters, query or
      // fragment), so a canonical redirect below never points off the site.
      const canonical = canonicalPath(decoded)
      if (canonical === undefined) return { answer: notFound(defaultLocale) }
      const { locale, path, prefixed } = splitPublicPath(locales, canonical)
      // Longer paths are refused on write: none is published.
      if (path.length > maxPathLength) return { answer: notFound(locale) }
      // One canonical form per page: no empty or dot segments, no trailing slash, no prefix
      // for the default locale.
      if (canonical !== decoded || (prefixed && locale === defaultLocale))
        return { answer: redirect(locale, pathOf(locale, path), 301) }
      return { locale, path }
    }

    const resolve = (raw: string) =>
      Effect.gen(function* () {
        const at = locate(raw)
        if (at.answer) return at.answer
        const { locale, path } = at
        const row = yield* publishedAt(locale, path)
        if (row && !row.restricted) {
          const found = yield* render(row, locale, path)
          if (Option.isSome(found)) return found.value
        }
        const rule = yield* redirects.lookup(locale, path)
        let answer = notFound(locale)
        if (Option.isSome(rule)) {
          const to = splitTarget(rule.value.to)
          answer = redirect(locale, withQuery(pathOf(locale, to.path), to.query), rule.value.status)
        }
        return row?.restricted ? { ...answer, tags: null } : answer
      }).pipe(Effect.orDie)

    const restricted = (raw: string) =>
      Effect.gen(function* () {
        yield* requirePermission('cms.restricted.view')
        const missing = new CmsNotFound({ id: raw })
        const at = locate(raw)
        if (at.answer) return yield* missing
        const row = yield* publishedAt(at.locale, at.path)
        if (!row?.restricted) return yield* missing
        const found = yield* render(row, at.locale, at.path)
        if (Option.isNone(found) || found.value.body.kind !== 'page') return yield* missing
        return found.value.body
      }).pipe(Effect.catchTag('SqlError', Effect.die))

    const site = (requested: string | undefined) =>
      Effect.gen(function* () {
        const locale = yield* checkLocale(requested)
        const rows = yield* sql<{ kind: string; key: string; published: unknown }>`
          select kind, key, published from cms.document
          where kind in ('settings', 'menu') and published is not null`.pipe(Effect.orDie)
        const settings = rows.find((r) => r.kind === 'settings')
        const menus = new Map(
          rows.filter((r) => r.kind === 'menu').map((r) => [r.key, decodeMenu(r.published).items]),
        )
        const systemLinks = Object.keys(definitions.systemPages).map((key) => ({
          type: 'system' as const,
          key,
        }))
        const content = yield* publicContent(
          locale,
          [
            {
              group: definitions.settings,
              data: settings ? decodeSettings(settings.published).data : {},
            },
          ],
          { links: [...systemLinks, ...[...menus.values()].flatMap(allLinks)] },
        )
        const body: PublicSite = {
          locale,
          locales,
          settings: content.data[0]!,
          menus: Object.fromEntries(
            Object.keys(definitions.menus).map((key) => [
              key,
              resolveMenuItems(menus.get(key) ?? [], locale, defaultLocale, content.href),
            ]),
          ),
          systemPages: Object.fromEntries(systemLinks.map((l) => [l.key, content.href(l)])),
        }
        return { body, tags: [cacheTags.all, cacheTags.site, ...content.tags] }
      })

    const collection = (
      key: string,
      query: {
        readonly locale?: string
        readonly locales?: 'all'
        readonly page?: number
        readonly perPage?: number
        readonly sort?: string
        readonly ref?: string
        readonly ids?: string
        readonly search?: string
      },
    ) =>
      Effect.gen(function* () {
        const definition = Object.hasOwn(definitions.collections, key)
          ? definitions.collections[key]
          : undefined
        if (!definition) return yield* new CmsNotFound({ id: key })
        const visible = publicGroup(definition)
        const locale = yield* checkLocale(query.locale)
        const page = query.page ?? 1
        const perPage = query.perPage ?? 20
        const filters: Array<Fragment> = [
          sql`d.kind = 'item'`,
          sql`d.key = ${key}`,
          sql`d.published is not null`,
        ]
        const across = query.locales === 'all'
        const paths = sql`select o.locale, o.path from cms.path o
          where o.document_id = d.id and o.locale in ${sql.in(locales)}`
        const availableIn = (l: string) =>
          sql`coalesce((d.published -> 'locales' -> ${l} ->> 'available')::boolean, true)`
        filters.push(
          !definition.routed
            ? sql.or((across ? locales : [locale]).map(availableIn))
            : across
              ? sql`exists (${paths})`
              : sql`p.path is not null`,
        )
        if (query.ref !== undefined) {
          if (!uuid.test(query.ref))
            return yield* new CmsInvalid({ message: '"ref" must be an item id.' })
          const fields = Object.entries(visible.fields).filter(([, f]) => f.kind === 'reference')
          filters.push(
            fields.length === 0
              ? sql`false`
              : sql.or(
                  fields.map(
                    ([name]) => sql`d.published->'data'->${name} @> to_jsonb(${query.ref}::text)`,
                  ),
                ),
          )
        }
        if (query.ids !== undefined) {
          const ids = [...new Set(query.ids.split(',').map((id) => id.trim()))]
          if (ids.length > 100 || !ids.every((id) => uuid.test(id)))
            return yield* new CmsInvalid({ message: '"ids" must list at most 100 item ids.' })
          filters.push(sql`d.id in ${sql.in(ids)}`)
        }
        let search: ReturnType<typeof itemSearch> | undefined
        if (query.search !== undefined) {
          const terms = parseSearch(query.search)
          if (!terms) return yield* new CmsInvalid({ message: `"search" must hold ${searchRule}.` })
          const offers = (l: string) =>
            definition.routed
              ? sql`exists (select from cms.path o where o.document_id = d.id and o.locale = ${l})`
              : availableIn(l)
          search = itemSearch(sql, {
            terms,
            visible,
            title: titleFieldOf(definition),
            shown: across
              ? sql`case ${sql.join(
                  ' ',
                  false,
                )([locale, ...locales].map((l) => sql`when ${offers(l)} then ${l}::text`))} end`
              : sql`${locale}::text`,
            fallback: defaultLocale,
          })
          filters.push(...search.filters)
        }
        const from = sql`cms.document d
          left join cms.path p on p.document_id = d.id and p.locale = ${locale}
          ${search ? search.from : sql``}
          where ${sql.and(filters)}`
        const sort = parseSort(visible, query.sort ?? 'newest')
        if (!sort)
          return yield* new CmsInvalid({
            message: `"sort" must be "newest", "oldest", or ${fieldSortRule}.`,
          })
        const order = documentOrder(
          sql,
          sort.direction,
          sort.field === undefined ? undefined : sql`d.published->'data'->${sort.field}`,
        )
        const [count, rows] = yield* Effect.all(
          [
            sql<{ total: string }>`select count(*) as total from ${from}`,
            sql<{
              id: string
              published: unknown
              published_at: Date
              path: string | null
              paths?: ReadonlyArray<Alternate> | null
            }>`
              select d.id, d.published, d.published_at, p.path
                ${across ? sql`, (select jsonb_agg(o) from (${paths}) o) as paths` : sql``}
              from ${from}
              order by ${search ? sql`${search.titleHits} desc, ` : sql``}${order}
              limit ${perPage} offset ${(page - 1) * perPage}`,
          ],
          { concurrency: 'unbounded' },
        ).pipe(Effect.orDie)
        const items = rows.map((r) => {
          const document = decodeItem(r.published)
          const alternates = !across
            ? undefined
            : definition.routed
              ? alternatesOf(r.paths ?? [])
              : availableLocales(locales, document.locales, false).map((l) => ({
                  locale: l,
                  path: null,
                }))
          const offered = alternates?.map((a) => a.locale) ?? [locale]
          const shown = offered.includes(locale) ? locale : listLocale(locales, offered)
          return { ...r, document, alternates, shown }
        })
        const contents = yield* Effect.forEach(
          Map.groupBy(items, (i) => i.shown),
          ([shown, group]) =>
            publicContent(
              shown,
              group.map((i) => ({ group: definition, data: i.document.data })),
            ).pipe(
              Effect.map(({ data, tags }) => ({
                data: group.map((i, at) => [i.id, data[at]!] as const),
                tags,
              })),
            ),
        )
        const data = new Map(contents.flatMap((c) => c.data))
        const body: PublicItems = {
          rows: items.map((item) => ({
            id: item.id,
            collection: key,
            path: item.path === null ? null : pathOf(locale, item.path),
            ...(item.alternates ? { alternates: item.alternates } : {}),
            data: data.get(item.id)!,
            publishedAt: item.published_at.toISOString(),
          })),
          total: Number(count[0]?.total ?? 0),
          page,
          perPage,
        }
        return {
          body,
          tags: [cacheTags.all, cacheTags.collection(key), ...contents.flatMap((c) => c.tags)],
        }
      })

    return { resolve, restricted, site, collection }
  })
