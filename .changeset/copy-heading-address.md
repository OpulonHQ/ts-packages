---
'@opulonjs/cms': minor
'@opulonjs/ui': minor
---

Editors can copy the address of a heading and paste it as a link in another page or item. In the link dialog of a rich text field, each heading under "Headings in this text" has a copy button. It copies the public path of the page or item in the content language being edited, followed by `#<id>`: the published path while the document is published in that language, else the path in the form. A heading saved without an `id` gets one, and the field counts as changed. When the browser refuses clipboard access, the address goes to the dialog's address field to be copied by hand.

`RichTextControl` and `Field/RichText` take an optional `path`, the public path of the document that holds the text. Without it the button copies `#<id>` alone.
