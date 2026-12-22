import { Effect } from 'effect'
import { SqlClient } from 'effect/sql/SqlClient'
import { CmsConflict, type Collection, labelText, storedValues } from '../api.ts'

export const checkUnique = (
  id: string | null,
  key: string,
  collection: Collection,
  data: Readonly<Record<string, unknown>>,
) =>
  Effect.gen(function* () {
    const wanted = storedValues(collection, data).filter(
      ({ field, value }) => field.unique && value !== undefined,
    )
    if (wanted.length === 0) return
    const sql = yield* SqlClient

    // Its own statement, so that the lookup below sees what the previous holder committed.
    yield* sql`select pg_advisory_xact_lock(hashtextextended(${`cms.unique:${key}`}, 0))`
    for (const { name, field, value, locale } of wanted) {
      const held = JSON.stringify({ [name]: locale === undefined ? value : { [locale]: value } })
      const [other] = yield* sql`select 1 from cms.document
        where kind = 'item' and key = ${key} and id is distinct from ${id}
          and (draft->'data' @> ${held}::jsonb or published->'data' @> ${held}::jsonb) limit 1`
      if (other)
        return yield* new CmsConflict({
          reason: 'value_taken',
          message: `${labelText(collection.label, 'en')}: "${labelText(field.label, 'en')}"${locale ? ` in ${locale}` : ''}: Another item already uses "${String(value)}".`,
          field: { label: field.label, ...(locale && { locale }) },
        })
    }
  }).pipe(Effect.catchTag('SqlError', Effect.die))
