---
'@opulonjs/admin': minor
'@opulonjs/cms': minor
'@opulonjs/core': minor
'@opulonjs/emails': minor
'@opulonjs/media': minor
'@opulonjs/users': minor
---

The admin's first load no longer includes the modules' HttpApi groups. In a host without a dashboard widget that calls an API, the first route is about 14 kB gzip smaller. Every `/api` export stays where it was. A host module gets the same effect when its `admin.ts` imports the permission and audit-action lists from a file of their own instead of `api.ts`.
