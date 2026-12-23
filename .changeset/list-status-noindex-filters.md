---
'@opulonjs/cms': minor
---

Editors can list all drafts, or everything hidden from search engines. Content > Pages and every collection list have a Status filter (Draft, Published, Unpublished changes). Pages and the lists of routed collections also have a Search engines filter (Hidden, Not hidden). Hidden means the draft has "Hide from search engines" on in at least one language it is available in. The filters combine with each other, the search, the language filter, sorting and paging.

- `GET /collections/:collection/items` of the Admin API takes an optional `status` (`draft`, `published` or `changed`) and `noindex` (`true` or `false`).
- The rows of `GET /pages`, and a page itself, carry `noindex`. **Code that builds a `PageSummary` or a `Page`, such as a test fixture, now needs that field.**
- `@opulonjs/cms/admin/screens` exports `useStateFilters`, `statusFilter` and `noindexFilter`. A host's own copy of the Pages or Collections screen keeps working and gets the filters when it is copied again.
