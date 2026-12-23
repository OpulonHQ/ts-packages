---
'@opulonjs/cms': minor
'@opulonjs/ui': minor
---

Editors can link to another page or item, or to one of its headings, without typing an address. The link dialog of a cms rich text field has a search, "Find a page or item". It finds the pages and the items of routed collections that are available in the content language being edited, by title or path. Picking one fills in its public path and lists its `h2` and `h3`; picking a heading adds `#<id>`. The path and the headings are the published ones while the target is published in that language, else the draft's. Headings without a stored `id` are left out, and the dialog says so.

- `GET /pages` and `GET /collections/:collection/items` of the Admin API take an optional `locale`: titles and paths are in it where the draft is available there. Without it the answers are unchanged. **Code that calls `listPages` on a client of `CmsGroup` now passes a query: `client.listPages({ query: {} })`.** `useContent().listPages()` works as before.
- `RichTextControl` and `Field/RichText` have a `link-target` slot in the link dialog. Its `pick(href)` puts an address in the address field; Apply stores it.
