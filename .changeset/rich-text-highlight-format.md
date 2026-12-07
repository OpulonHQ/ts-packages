---
'@opulonjs/cms': minor
'@opulonjs/ui': minor
---

A host can turn on extra rich text formats per field. One ships: `highlight`, a bare `<mark>`. `fields.richText({ formats: ['highlight'] })` adds a Highlight button after Strikethrough in that field's editor and makes Save keep `<mark>`, without any attribute. `defineCms({ richTextFormats: ['highlight'] })` does the same for the built-in `rich_text` section. A field without the option keeps today's toolbar and sanitizer output, so `<mark>` is dropped there and its text kept. `sanitizeRichText` from `@opulonjs/cms/server` is unchanged: it keeps no extra format. In `@opulonjs/ui`, `RichTextButton` gains `'highlight'`, which is not in `defaultRichTextToolbar`; `RichTextControl` loads the highlight mark only when its toolbar has the button. `@opulonjs/ui` now depends on `@tiptap/extension-highlight`. The packages ship no CSS for `mark`: the public site styles it.
