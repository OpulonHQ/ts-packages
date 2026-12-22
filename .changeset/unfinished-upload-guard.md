---
'@opulonjs/media': minor
---

Leaving a screen while a `MediaPicker` upload runs, or waits for a save to finish, asks "Discard unsaved changes?" first, on a route change and when the tab closes. Once the file is picked or the upload fails, the picker asks nothing. This covers every screen with a picker, cms editors and rich text images included.
