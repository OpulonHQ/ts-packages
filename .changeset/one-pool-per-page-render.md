---
'@opulonjs/core': patch
'@opulonjs/cms': patch
---

A page rendered through `cmsNitroPlugin` makes all its cms reads over one Worker runtime, so one database pool, instead of building a runtime and opening a new database connection for every read. The plugin marks the reads of one answered request with `ctx.sharedUntil`, a new optional field of `WorkerContext`: `createWorker`'s `fetch` serves every call carrying the same promise from one runtime and disposes it, after draining Background work, once the promise settles. A call without `sharedUntil` builds and disposes its own runtime as before, as do reads through `cmsNitroHooks` installed without the plugin.
