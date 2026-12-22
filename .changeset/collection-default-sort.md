---
'@opulonjs/cms': minor
---

A collection's admin list can open in the order of one of its fields: `defaultSort: 'position:asc'` lists booking topics by position. The option takes a text, number, select or custom field that is not localized, and `defineCms` refuses any other. Items without a value come last. A click on a column header still sorts by that column. `GET /collections/<key>/items` in the Admin API uses the same default when the request has no `sort`, and takes `sort=<field>:asc` or `sort=<field>:desc` for that field. A collection without `defaultSort` lists the latest update first, as before.

`filters` also takes a boolean field: the admin list offers Yes and No, and the Admin API takes `filter=<field>:true` or `filter=<field>:false`. An item without a value counts as No.
