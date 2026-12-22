import type { SqlClient } from 'effect/sql/SqlClient'
import type { Fragment } from 'effect/sql/Statement'

/** `order by` for documents aliased `d`: by a jsonb field `value` when given, then by publish time. */
export const documentOrder = (sql: SqlClient, direction: 'asc' | 'desc', value?: Fragment) => {
  const way = sql.literal(direction)
  const order = [sql`d.published_at ${way}`, sql`d.id ${way}`]
  if (value)
    order.unshift(
      sql`case when jsonb_typeof(${value}) = 'number' then (${value})::numeric end ${way} nulls last`,
      sql`case when jsonb_typeof(${value}) = 'string' then ${value} #>> '{}' end collate "C" ${way} nulls last`,
    )
  return sql.csv(order)
}
