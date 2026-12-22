import { Effect } from 'effect'
import { SqlClient } from 'effect/sql/SqlClient'

export default Effect.gen(function* () {
  const sql = yield* SqlClient
  yield* sql`create table cms.preview_link (
    id uuid primary key,
    document_id uuid not null unique references cms.document (id) on delete cascade,
    token_hash text not null unique,
    expires_at timestamptz not null,
    created_by text,
    created_at timestamptz not null default now()
  )`
})
