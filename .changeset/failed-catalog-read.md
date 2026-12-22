---
'@opulonjs/admin': minor
---

A module catalog that fails to load while the admin reads the signed-in user now counts as a failed read, the same as a failed `/me`. A first load shows the failure message instead of loading forever, and an open shell stays up. A language change that the server saved no longer reports a failure, and a session that ended meanwhile still leads to sign-in.
