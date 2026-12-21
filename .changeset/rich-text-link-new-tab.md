---
'@opulonjs/ui': minor
'@opulonjs/cms': minor
'@opulonjs/emails': patch
---

A rich text link can open in a new tab: the link popover of `RichTextControl` has an "Open in new tab" switch (English, Slovak, Italian), and cms keeps `target="_blank"` on such a link when it saves, always with `rel="noopener noreferrer"`. Any other `target` and any `rel` sent with the HTML are dropped; a link without the option is stored as before. The editor no longer writes Tiptap's default `target` and `rel` on every link. `RichTextControl` takes `:new-tab-links="false"` to hide the switch; the email template editor does, since an email body keeps only `href`.
