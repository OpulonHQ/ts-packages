---
'@opulonjs/cms': minor
'@opulonjs/media': minor
'@opulonjs/ui': minor
---

Rich text can hold images from the media library. Turn the `image` format on per field with `fields.richText({ formats: ['image'] })`, or with `defineCms({ richTextFormats: ['image'] })` for the built-in `rich_text` section; a field without it is unchanged. The toolbar's Image button opens the media picker. The stored HTML is `<img data-media="<media id>">`, which an import can write through the Admin API; the sanitizer drops any other image. The Read API, the page previews and the item preview answer `<img>` with `src`, `srcset`, `width`, `height` and the media item's alt text, and the answer carries the item's cache tag. An image whose media item is gone is left out. The site styles the tag: add `max-width: 100%; height: auto`.

`RichTextControl` and `Field/RichText` take an `image` toolbar tool, a `resolveImage` prop and an `image` slot. `MediaPicker` has a `trigger` slot that replaces its preview and buttons. Its `picked-close` event fires when the dialog closes after a pick, so the caller can choose where the focus goes.
