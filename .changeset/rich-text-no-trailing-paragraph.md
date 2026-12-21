---
'@opulonjs/ui': patch
---

A rich text that ends in a heading, a list or a quote no longer shows unsaved changes as soon as the cursor is placed in it. The editor used to append an empty paragraph to such a text on the first click, which changed the value before anything was typed. Press Enter at the end of the last block to continue with a paragraph.
