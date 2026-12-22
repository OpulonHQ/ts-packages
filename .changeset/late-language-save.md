---
'@opulonjs/admin': minor
---

When an unmounted admin's language save answers late, every signed-in admin still mounted on the page reads the user again and shows the language the server holds. Before, an admin mounted in its place kept showing its own pick after the older save had replaced it on the server.
