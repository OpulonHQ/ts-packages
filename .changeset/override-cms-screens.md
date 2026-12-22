---
'@opulonjs/admin': minor
'@opulonjs/cms': minor
---

A host can replace a cms admin screen with its own copy through `createAdmin({ overrides })`, for example `cms.collections`. The copy gets the definitions and widgets of `cmsAdmin()`, and the new entry `@opulonjs/cms/admin/screens` exports the composables and form components the cms screens use. An admin module can now have an `install(app)` function, which `createAdmin` calls before the admin mounts.
