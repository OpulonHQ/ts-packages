---
'@opulonjs/cms': minor
---

The Read API can search a collection's published items. `GET /api/cms/collections/posts?locale=it&search=contratto+lavoro`, or `cms.collection('posts', { locale: 'it', search: 'contratto lavoro' })` in the site client, lists the items whose title or rich text holds every word, in any case and also inside a longer word. Items with more of the words in the title come first, then `sort` applies. Paging, `total`, the row shape and the cache tags are those of the list, so a host that searched `cms.document` itself can use the ids of the answer instead.

A search holds 1 to 10 different words in at most 200 characters; anything else answers 400. A private field is never searched. Without `search` the answer is unchanged. No migration.
