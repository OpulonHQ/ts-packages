---
'@opulonjs/cms': minor
---

`useHead(buildHead(resolved, site, { origin }))` passes a Nuxt typecheck without a mapping or a cast. `CmsHead` types each `meta` entry as either `{ name, content }` or `{ property, content }` and each `link` entry as either a canonical or an `hreflang` alternate, in mutable arrays. The emitted head is unchanged, and a host that maps the result itself can keep doing so. Code that builds a `CmsHead` itself now has to use those entry shapes and mutable arrays.
