---
'@opulonjs/cms': minor
---

The editor of a page and of a routed collection item has View live and View draft links in its header, opening the site in a new tab. View draft uses `preview.url` with the saved draft's path. View live uses the new `cmsAdmin({ live: { url } })` option with the published path, and shows only while the document is published in the chosen content language. Both functions now also receive `collection`, the collection key of an item, unset for a page; the argument type is exported as `CmsUrlTarget` and the option type as `CmsLiveOptions`. A URL that is not `http(s)` shows no link. Status, the links, Publish and a More actions menu holding Unpublish and Delete form one row; site settings and menus get the same menu for Unpublish.
