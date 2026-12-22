---
'@opulonjs/cms': minor
---

`fields.text` takes `pattern` and `unique`. A booking topic's URL key that is a lowercase slug and unique in its collection is `fields.text({ label: 'URL key', localized: false, pattern: { regex: /[a-z0-9]+(?:-[a-z0-9]+)*/, message: 'Use lowercase letters, digits and dashes.' }, unique: true })`. The server checks both on create, save, restore and publish, and the admin names the field and the rule in its own language.

`pattern` works for text fields in collections, section types, site settings and list items, and the whole value must match. `unique` works for a collection's own text fields, counts drafts and published versions, and is per language for a localized field. The Admin API answers 400 `CmsInvalid` with `reason: 'pattern'` or 409 `CmsConflict` with `reason: 'value_taken'`, both with the refused `field`. Stored values that break a newly added rule stay readable and published until the next save of that item. Fields without the options work as before. No migration.
