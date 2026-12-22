import type { SqlClient } from 'effect/sql/SqlClient'
import type { Fragment } from 'effect/sql/Statement'
import type { Field, FieldGroup } from '../api.ts'

const maxLength = 200
const maxTerms = 10

export const searchRule = `1 to ${maxTerms} words in at most ${maxLength} characters`

export const parseSearch = (search: string): ReadonlyArray<string> | undefined => {
  const words = search.split(/[\s\0]+/).filter((word) => word !== '')
  const terms = [...new Map(words.map((word) => [word.toLowerCase(), word])).values()]
  return search.length > maxLength || terms.length === 0 || terms.length > maxTerms
    ? undefined
    : terms
}

export const itemSearch = (
  sql: SqlClient,
  {
    terms,
    visible,
    title,
    shown,
    fallback,
  }: {
    readonly terms: ReadonlyArray<string>
    readonly visible: FieldGroup
    readonly title: string | undefined
    readonly shown: Fragment
    readonly fallback: string
  },
) => {
  const htmlText = (html: Fragment) =>
    [
      ['&lt;', '<'],
      ['&gt;', '>'],
      ['&quot;', '"'],
      ['&amp;', '&'],
    ].reduce(
      (text, [entity, character]) => sql`replace(${text}, ${entity}, ${character})`,
      sql`regexp_replace(
        regexp_replace(${html}, '<(/?(p|ul|ol|li|h2|h3|blockquote)|br|img)', ' <', 'g'),
        '<[^>]*>', '', 'g')`,
    )
  const textOf = (name: string, field: Field, data: Fragment): Fragment => {
    if (field.item) {
      const texts = richTexts(field.item, sql`entry -> 'data'`)
      return sql`(select string_agg(concat_ws(' ', ${sql.csv([sql`null`, ...texts])}), ' ')
        from jsonb_path_query(${data} -> ${name}, '$[*]') entry)`
    }
    const value = field.localized
      ? sql`coalesce(${data} -> ${name} ->> shown, ${data} -> ${name} ->> ${fallback})`
      : sql`${data} ->> ${name}`
    return field.kind === 'richText' ? htmlText(value) : value
  }
  const richTexts = (fields: FieldGroup['fields'], data: Fragment) =>
    Object.entries(fields)
      .filter(([, field]) => field.kind === 'richText' || field.kind === 'list')
      .map(([name, field]) => textOf(name, field, data))

  const data = sql`d.published -> 'data'`
  const titleField =
    title !== undefined && Object.hasOwn(visible.fields, title) ? visible.fields[title] : undefined
  const titleText = title !== undefined && titleField ? textOf(title, titleField, data) : sql`null`
  const holds = (text: Fragment) => (term: string) => sql`strpos(${text}, lower(${term})) > 0`
  return {
    from: sql`cross join lateral (
      select lower(coalesce(${titleText}, '')) as title,
        lower(concat_ws(' ', ${sql.csv([titleText, ...richTexts(visible.fields, data)])})) as text
      from (select ${shown} as shown offset 0) l offset 0) s`,
    filters: terms.map(holds(sql`s.text`)),
    titleHits: sql.join(' + ')(terms.map(holds(sql`s.title`)).map((hit) => sql`(${hit})::int`)),
  }
}
