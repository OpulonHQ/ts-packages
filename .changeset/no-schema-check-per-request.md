---
'@opulonjs/users': patch
---

A signed-in API call spends less time on the database before its handler runs.

- It no longer runs Better Auth's schema validation. An instance is built per request, so every admin call read `current_schemas` and the whole column catalog before its session: two extra database round trips of five. The users tables come from the package's own migrations, which `opulon migrate` applies.
- It reads the session and the user's permissions at the same time instead of one after the other. The permission read finds the user through the session token and is used only when Better Auth returned a session of that same user; otherwise the permissions are read again for the user Better Auth named.
