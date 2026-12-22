---
'@opulonjs/cms': minor
---

The Read API and the site client order a collection list by one of its fields: `sort=date:desc` or `sort=date:asc`, for a text, number, select or custom field that is not localized. A list sorted by its own date field keeps its order when an old item is published again. Items without a value come last in both directions. `newest`, `oldest` and no `sort` answer as before. Any other `sort` is refused with a `CmsInvalid` that names the parameter.
