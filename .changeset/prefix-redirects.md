---
'@opulonjs/cms': minor
---

A redirect can cover a path prefix: `/testimonials/*` to `/reviews` sends every path below `/testimonials` to one page, and `/blog/*` to `/news/*` keeps the rest of the address. It works in the Redirects screen, the Admin API and the CSV import. Published pages and exact redirects win over a prefix, and the longer prefix wins. A prefix redirect that would loop is refused as `redirect_loop`. New redirects may use `*` only as the whole last part of a path; a redirect stored earlier with a literal `/*` source keeps matching only that address until it is saved again. No migration.
