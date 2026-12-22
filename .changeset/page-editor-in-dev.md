---
'@opulonjs/admin': patch
---

The cms page editor opens in a host's Vite dev server. It failed there with "does not provide an export named 'default'", because Vite served the CommonJS package `sanitize-html` as it is. The `opulonAdmin()` preset now has Vite prebundle it when the host installs `@opulonjs/cms`, so the host adds no configuration. Built admins were not affected.
