import type { SqlClient } from 'effect/sql/SqlClient'

export const unrestricted = (sql: SqlClient) =>
  sql`(d.published->>'restricted') is distinct from 'true'`
