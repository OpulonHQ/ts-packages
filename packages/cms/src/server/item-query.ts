import { requirePermission } from '@opulonjs/core'
import { listDefaultPerPage } from '@opulonjs/core/api'
import { Effect, Schema } from 'effect'
import { SqlClient } from 'effect/sql/SqlClient'
import type { Fragment } from 'effect/sql/Statement'
import { CmsInvalid, type Collection, ItemPage, type ItemQuery, titleFieldOf } from '../api.ts'
import { parseFieldSort } from '../document-rules.ts'
import { documentOrder } from './document-order.ts'

export const listItems = Effect.fn('Items.list')(
  function* ({
    collection,
    definition,
    locales,
    query,
  }: {
    readonly collection: string
    readonly definition: Collection
    readonly locales: ReadonlyArray<string>
    readonly query: ItemQuery
  }) {
    yield* requirePermission('cms.collections.view')
    const sql = yield* SqlClient
    const locale = locales[0]!
    if (query.availableIn !== undefined && !locales.includes(query.availableIn))
      return yield* new CmsInvalid({ message: `"${query.availableIn}" is not a content locale.` })
    const availableIn = (code: string) =>
      sql`coalesce((draft -> 'locales' -> ${code} ->> 'available')::boolean, ${sql.literal(definition.routed ? 'false' : 'true')})`
    const each = locales.map((code) => sql`case when ${availableIn(code)} then ${code}::text end`)
    const available = sql`array_remove(array[${sql.csv(each)}], null)`

    const status = sql`case when published is null then 'draft' when draft = published then 'published' else 'changed' end`
    const hidden = sql.or(
      locales.map(
        (code) =>
          sql`(${availableIn(code)} and coalesce((draft -> 'locales' -> ${code} -> 'seo' ->> 'noindex')::boolean, false))`,
      ),
    )

    const field = titleFieldOf(definition)
    const value =
      field === undefined
        ? sql`null::jsonb`
        : definition.fields[field]?.localized
          ? sql`draft -> 'data' -> ${field} -> shown`
          : sql`draft -> 'data' -> ${field}`
    const title = sql`coalesce(nullif(case when jsonb_typeof(${value}) = 'string' then ${value} #>> '{}' end, ''),
      nullif(draft -> 'locales' -> shown -> 'seo' ->> 'title', ''), nullif(own_path, ''), 'Untitled')`
    const path = sql`case when own_path = '' or shown = ${locale} then own_path
      when own_path = '/' then '/' || shown else '/' || shown || own_path end`
    const perPage = query.perPage ?? listDefaultPerPage
    const page = query.page ?? 1
    const search = query.search?.trim()
    const ids =
      query.ids === undefined ? undefined : [...new Set(query.ids.toLowerCase().split(','))]
    const filters = []
    for (const filter of query.filter ?? []) {
      const at = filter.indexOf(':')
      const name = filter.slice(0, at)
      if (!definition.filters?.includes(name))
        return yield* new CmsInvalid({ message: `The list cannot be filtered by "${name}".` })
      const boolean = definition.fields[name]?.kind === 'boolean'
      const language = boolean ? sql`coalesce((${available})[1], ${locale})` : sql`${locale}`
      const stored = definition.fields[name]?.localized
        ? sql`draft -> 'data' -> ${name} -> ${language}`
        : sql`draft -> 'data' -> ${name}`
      const wanted = filter.slice(at + 1)
      filters.push(
        boolean
          ? sql`coalesce(${stored} #>> '{}', 'false') = ${wanted}`
          : sql`${stored} @> to_jsonb(${wanted}::text)`,
      )
    }
    const direction = sql.literal(query.direction ?? 'desc')
    const columns: Readonly<Record<string, Fragment>> = {
      title: sql`lower(title)`,
      path: sql`lower(path)`,
      status: sql`status`,
      updatedAt: sql`updated_at`,
    }
    const sort = query.sort ?? definition.defaultSort ?? 'updatedAt'
    const column = columns[sort]
    const fieldSort = parseFieldSort(definition, sort)
    const defaultField = parseFieldSort(definition, definition.defaultSort ?? '')?.field
    const order = column
      ? sql`${column} ${direction}, id ${direction}`
      : fieldSort && fieldSort.field === defaultField
        ? documentOrder(sql, fieldSort.direction, sql`d.sort_value`)
        : undefined
    if (!order) return yield* new CmsInvalid({ message: `The list cannot be sorted by "${sort}".` })
    if (query.availableIn !== undefined) filters.push(availableIn(query.availableIn))
    if (query.status !== undefined) filters.push(sql`${status} = ${query.status}`)
    if (query.noindex !== undefined)
      filters.push(query.noindex === 'true' ? hidden : sql`not ${hidden}`)
    const result = yield* sql`with documents as not materialized (
      select *, ${available} as locales from cms.document
      where kind = 'item' and key = ${collection}
        ${ids ? sql`and id = any(string_to_array(${ids.join(',')}, ',')::uuid[])` : sql``}
        and ${sql.and(filters)}
    ), shown as not materialized (
      select *, coalesce(draft -> 'locales' -> shown ->> 'path', '') as own_path from (
        select *, case
          ${query.locale === undefined ? sql`` : sql`when ${query.locale}::text = any(locales) then ${query.locale}::text`}
          when ${locale}::text = any(locales) or cardinality(locales) = 0
          then ${locale}::text else locales[1] end as shown
        from documents) d
    ), summaries as not materialized (
      select id, key as collection, ${title} as title, ${path} as path, locales,
        ${status} as status,
        updated_at, published_at, version
        ${fieldSort ? sql`, draft -> 'data' -> ${fieldSort.field} as sort_value` : sql``}
      from shown
    ), filtered as not materialized (
      select * from summaries ${search ? sql`where strpos(lower(title), lower(${search})) > 0 or strpos(lower(path), lower(${search})) > 0` : sql``}
    ), paged as (
      select * from filtered d order by ${order} limit ${perPage} offset ${(page - 1) * perPage}
    ) select (select count(*)::float8 from filtered) as total,
      coalesce((select jsonb_agg(jsonb_build_object(
        'id', id::text, 'collection', collection, 'title', title, 'path', path,
        'locales', to_jsonb(locales), 'status', status,
        'updatedAt', to_char(updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'publishedAt', to_char(published_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'version', version
      ) order by ${order}) from paged d), '[]'::jsonb) as rows`
    return yield* Schema.decodeUnknownEffect(ItemPage)(result[0])
  },
  Effect.catchTags({ SqlError: Effect.die, SchemaError: Effect.die }),
)
