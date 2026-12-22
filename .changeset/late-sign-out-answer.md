---
'@opulonjs/admin': minor
---

A sign-out or language change that answers after the admin saw its session end no longer changes what a newer sign-in of the same user shows. Before, a slow sign-out answer followed by a failed read sent the returned user to sign-in while their new session was valid.
