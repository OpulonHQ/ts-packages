# Rich text images are references to media items, resolved by the Read API

`'image'` is one more rich text format the host turns on per field (ADR 0007). The stored HTML holds `<img data-media="<media id>">` and no other attribute. The sanitizer drops an image without a valid media id, so posted HTML never brings its own `src`, `srcset`, `alt` or handler. An import writes the same tag through the Admin API.

The Read API, the page previews and the item preview replace the reference with `<img src srcset width height alt>`, escaped, from the resolver that serves media fields. The answer carries the image's `media:<id>` tag, so replacing the file or editing its alt text refreshes the page (ADR 0006). An id that resolves to nothing, or to a PDF, leaves no tag, and the answer keeps its cache tag.

The image is a block in the editor. `ui` cannot import `media` (ADR 0001), so `RichTextControl` takes `resolveImage` to show an image and an `image` slot for the picker, and cms fills both. The tag name exists in `packages/cms/src/sanitize.ts`, `packages/cms/src/server/rich-text-images.ts` and `packages/ui/src/rich-text-image.ts`; the sanitizer is the authority.

This supersedes one sentence of ADR 0008: the allowlist also widens by `data-media` on `<img>`.

We rejected storing the URL, which goes stale when the file is replaced and hides the dependency from the cache tags. We rejected resolving in the site's components, because hosts render the HTML as it arrives and would each need a lookup. We rejected alt text per use: it comes from the media item, like a media field's. Decided in TSPACK-81.
