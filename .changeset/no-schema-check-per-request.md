---
'@opulonjs/users': patch
---

A signed-in API call no longer runs Better Auth's schema validation. An instance is built per request, so every admin call read `current_schemas` and the whole column catalog before its session: two extra database round trips of five. The users tables come from the package's own migrations, which `opulon migrate` applies.
