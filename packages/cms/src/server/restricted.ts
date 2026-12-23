import type { SqlClient } from 'effect/sql/SqlClient'

/** The published document of `cms.document d` is not for signed-in staff only. */
export const unrestricted = (sql: SqlClient) =>
  sql`(d.published->>'restricted') is distinct from 'true'`
