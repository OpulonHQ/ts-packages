---
'@opulonjs/cms': minor
---

Editors can share a draft with a person who has no admin account. **Share draft**, next to View draft in the page editor and the editor of a routed collection item, copies a link that opens the saved draft on the host site for 7 days, shows when it expires, and revokes it. Whoever may edit the document may share it. A document has one link, and a new one replaces it.

- `GET /pages/:id/preview` and `GET /items/:id/preview` accept the link's `?token=` in place of a session, for that document only. Any other token gets the answer a request without a session gets, and 429 after 30 wrong ones in a minute from one address. Previews now also carry `X-Robots-Tag: noindex, nofollow`.
- `POST`, `GET` and `DELETE` on `/pages/:id/share-link` and `/items/:id/share-link` create, describe and revoke the link; an item of a collection that is not routed answers 404 to creating one. Creating and revoking are audited; only a hash of the token is stored.
- `previewPage` and `previewItem` of the site client take the token as their third argument. **A site has to pass `?token` on from its preview route for shared links to open.** `CmsRequestError` leaves the token out of its `url` and message.
- The nuxt hooks answer a `?preview&token` request without forwarding the visitor's cookie, never cached publicly, with `Referrer-Policy: no-referrer` and `X-Robots-Tag`. A site without the hooks does the same on its preview route itself, `Cache-Control: private, no-store` on the page's HTML included (see "Share a draft" in the README).

Migration `0007_preview_link` adds the table `cms.preview_link`.
