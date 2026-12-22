---
'@opulonjs/admin': minor
'@opulonjs/users': minor
---

A module or host can name its permission group on the Roles screen: add `permissionGroups: { <first key segment>: 'Heading' }` to a module catalog or to `createAdmin`'s `messages`, per admin language. A group without a name keeps the humanized segment. A module catalog's top-level `permissionGroups` key is now served as `permissionGroups.<id>`, no longer under the module id.
