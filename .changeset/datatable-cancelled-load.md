---
'@opulonjs/ui': minor
---

`DataTable` no longer logs a cancelled load as a console error: one still running when the page is left or reloaded, when the table unmounts, or when a newer load replaces it. A load that was running when the user chose Stay at a leave prompt, and then fails, shows "Try again" but is not logged. Any other failed load is still logged and shown with "Try again".
