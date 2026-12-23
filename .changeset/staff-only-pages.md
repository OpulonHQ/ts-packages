---
'@opulonjs/cms': minor
---

Editors can publish a page that only signed-in staff can open, at its normal address. The page settings have a **Signed-in staff only** switch, which takes effect on publish and is kept in revisions. Staff open the page with the new permission `cms.restricted.view`. For everyone else the address is not found, or answers the redirect that covers it, and links, menus, system page paths and the sitemap leave the page out.

- **Add `cms.restricted.view` to the roles that should open these pages.** Super admins have it; existing custom roles do not. It gives no access to the admin's cms screens, drafts or cache purge status.
- `GET /api/cms/restricted?path=` answers such a page to permitted staff, never cached. `resolve` of the site client asks it when the public answer is an uncached not found or redirect, and the nuxt hooks forward the visitor's cookie to that endpoint only. A server-rendered site without the hooks forwards the cookie and keeps the HTML uncached itself (see "Publish a page for signed-in staff only" in the README).
- **Host code that queries `cms.document` itself, such as a site search, must leave these pages out:** `(published->>'restricted') is distinct from 'true'`. `resolveLinks` leaves them out by default.
- `PageDocument` has an optional `restricted`, and `PageSummary` a `restricted` that follows the published version, or the draft of an unpublished page. **Code that builds a `PageSummary` or a `Page`, such as a test fixture, now needs that field.**

No migration. Unpublish these pages before going back to an earlier version, which would serve them to everyone.
