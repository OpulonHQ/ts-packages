---
'@opulonjs/cms': minor
'@opulonjs/ui': minor
---

A rich text heading keeps a stable `id`, and the editor's link dialog offers the headings of the text as link targets. The cms sanitizer now keeps `id` on `h2` and `h3` when it is 1 to 64 letters, digits, `-` or `_` and not already used in the field value; any other `id` is dropped. A link `href="#<id>"` is stored as before. In the cms admin the editor gives a new heading an id such as `h-3fa9c2d1`, keeps it when the heading is reworded, and gives older headings one when their field is next edited. `CmsRichText` outputs the stored ids, so the link scrolls with no host code. Stored content is not migrated and renders unchanged until then. `RichTextControl` and `FieldRichText` take a new `headingIds` prop, off by default, for hosts whose own sanitizer keeps `id` on headings; the kit text has a new `linkHeadings` string.
