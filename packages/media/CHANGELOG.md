# @opulonjs/media

## 0.12.0

### Patch Changes

- @opulonjs/admin@0.12.0
  - @opulonjs/core@0.12.0
  - @opulonjs/ui@0.12.0

## 0.11.0

### Minor Changes

- 5dfdd55: The admin's first load no longer includes the modules' HttpApi groups. In a host without a dashboard widget that calls an API, the first route is about 14 kB gzip smaller. Every `/api` export stays where it was. A host module gets the same effect when its `admin.ts` imports the permission and audit-action lists from a file of their own instead of `api.ts`.
- f57109c: Each media item in the Admin API carries `sha256`, the lowercase hex SHA-256 of its stored original, so an import can skip a file that is already stored. Uploading and replacing a file write it; an item stored before migration `0002_add_item_sha256` answers `null` until its file is replaced. `safeFilename(name, mime)`, the rule for stored filenames, is exported from `@opulonjs/media/api`.
- a65c0f5: Rich text can hold images from the media library. Turn the `image` format on per field with `fields.richText({ formats: ['image'] })`, or with `defineCms({ richTextFormats: ['image'] })` for the built-in `rich_text` section; a field without it is unchanged. The toolbar's Image button opens the media picker. The stored HTML is `<img data-media="<media id>">`, which an import can write through the Admin API; the sanitizer drops any other image. The Read API, the page previews and the item preview answer `<img>` with `src`, `srcset`, `width`, `height` and the media item's alt text, and the answer carries the item's cache tag. An image whose media item is gone is left out. The site styles the tag: add `max-width: 100%; height: auto`.

  `RichTextControl` and `Field/RichText` take an `image` toolbar tool, a `resolveImage` prop and an `image` slot. `MediaPicker` has a `trigger` slot that replaces its preview and buttons. Its `picked-close` event fires when the dialog closes after a pick, so the caller can choose where the focus goes.

- 0a671cb: Leaving a screen while a `MediaPicker` upload runs, or waits for a save to finish, asks "Discard unsaved changes?" first, on a route change and when the tab closes. Once the file is picked or the upload fails, the picker asks nothing. This covers every screen with a picker, cms editors and rich text images included.

### Patch Changes

- Updated dependencies [0da6930]
- Updated dependencies [129c7fd]
- Updated dependencies [bf5b443]
- Updated dependencies [5dfdd55]
- Updated dependencies [6c2d341]
- Updated dependencies [dad3106]
- Updated dependencies [f127989]
- Updated dependencies [9b88d71]
- Updated dependencies [dee2ca2]
- Updated dependencies [dee2ca2]
- Updated dependencies [a65c0f5]
  - @opulonjs/ui@0.11.0
  - @opulonjs/admin@0.11.0
  - @opulonjs/core@0.11.0

## 0.10.0

### Patch Changes

- Updated dependencies [f08497d]
- Updated dependencies [a378d29]
- Updated dependencies [ab3de1a]
  - @opulonjs/ui@0.10.0
  - @opulonjs/admin@0.10.0
  - @opulonjs/core@0.10.0

## 0.9.0

### Minor Changes

- a90a285: Media details has a Crop button for JPEG, PNG, WebP and AVIF images. Drag or resize the frame, type an exact width and height in pixels, pan the image and zoom it. Save crop replaces the file like Replace file does, so pages using the item show the cropped version; Save as copy adds the crop as a new item named `<name>-cropped`. An AVIF is saved as WebP. The crop happens in the browser at the source resolution and goes through the existing replace and upload endpoints. The cropper (`cropperjs`) loads only when Crop is opened.

### Patch Changes

- @opulonjs/admin@0.9.0
  - @opulonjs/core@0.9.0
  - @opulonjs/ui@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [0abc228]
  - @opulonjs/ui@0.8.0
  - @opulonjs/admin@0.8.0
  - @opulonjs/core@0.8.0

## 0.7.0

### Patch Changes

- Updated dependencies [b0885d6]
- Updated dependencies [96669fc]
- Updated dependencies [ca656c1]
  - @opulonjs/core@0.7.0
  - @opulonjs/ui@0.7.0
  - @opulonjs/admin@0.7.0

## 0.6.0

### Patch Changes

- @opulonjs/admin@0.6.0
  - @opulonjs/core@0.6.0
  - @opulonjs/ui@0.6.0

## 0.5.1

### Patch Changes

- @opulonjs/admin@0.5.1
  - @opulonjs/core@0.5.1
  - @opulonjs/ui@0.5.1

## 0.5.0

### Minor Changes

- 6c70812: A host chooses the admin languages: `createAdmin({ locales: ['en', 'it'], defaultLocale: 'it' })`. The language menu, the language picker on the account and user screens, Nuxt UI's own texts and the kit's texts follow that list; a user whose saved language is not offered gets the default. With one language offered the language menu is hidden. Without `locales` the admin offers English and Slovak as before. `createAdmin` throws when `defaultLocale` is not one of the offered languages. Before sign-in the page is marked with the language it shows (`<html lang>`): the default language on a fresh start, the language the user had after a sign-out. It shows English for a text the auth module's catalog lacks.

  The packages ship Italian catalogs next to English and Slovak for the shell, the kit and the users, cms, emails and media modules. `@opulonjs/ui` exports `nuxtUiIt`; `useAdmin().locales` holds the offered list.

  An admin module needs only an English catalog: `defineAdminModule({ messages: { en } })`. Other languages are optional and may be partial, and a text a language lacks is shown in English. `defineAdminModule` returns the loaders it was given as present (`module.messages.sk()` still compiles for a module that has `sk`), and accepts a named interface of loaders. The type check that a second catalog labels every permission and audit action is gone; only the English catalog must label them.

### Patch Changes

- Updated dependencies [6c70812]
- Updated dependencies [0ad9cc4]
- Updated dependencies [49cbf90]
- Updated dependencies [15ed652]
- Updated dependencies [46d314a]
- Updated dependencies [f69140b]
  - @opulonjs/admin@0.5.0
  - @opulonjs/ui@0.5.0
  - @opulonjs/core@0.5.0

## 0.4.0

### Patch Changes

- @opulonjs/admin@0.4.0
  - @opulonjs/core@0.4.0
  - @opulonjs/ui@0.4.0

## 0.3.0

### Patch Changes

- @opulonjs/admin@0.3.0
  - @opulonjs/core@0.3.0
  - @opulonjs/ui@0.3.0

## 0.2.0

### Minor Changes

- 8002758: One language switch per editor instead of a tab strip on every field. While the host has more than one content locale, the page, item, site settings and menu editors show `LocaleSwitch` ("Content language", the language names from `languageName`) above the form, and every localized field, the path, availability and SEO of a page or routed item, and every menu entry's label show the chosen language; the other languages' controls stay mounted and hidden, so nothing typed in them is lost and focus can reach them. The language last chosen holds for every cms editor of the admin until the page reloads, which starts on the first content locale again. Each label shows once (the legend that repeated it is gone). With several content locales a field every language shares says "All languages" next to its label, and a localized control's description names its language for screen readers only (the switch shows it); with one locale there is no switch and neither. The page editor's switch and its preview language are one value: changing either changes both, and a click in the preview turns the editor to the preview's language before focusing the field. A save or publish the server refuses for a value of one language turns the editor to that language, read from the message (`at ["title"]["it"]`, "The it path …", "… is required in en.", "… needs a label in en."). The revision shown under an editor follows its language and has its own switch over the content locales and any other locale its snapshot holds; a language the snapshot lacks shows empty, and one only the snapshot holds is chosen in the revision alone, leaving the editor's language as it was. Stored data, the API and form field names are unchanged.

  Host field widgets now receive `hint`: "All languages" on a field every language shares while there are several content locales, unset otherwise. Declare it (`hint?: string` in `defineProps`) and show it next to the label, as `CmsWidgetProps` documents; a widget that does not declare it, and keeps `inheritAttrs`, gets it as a `hint` attribute on its root element. A localized widget gets no language: the built-in ones read it out through `srHint`.

  `LocaleSwitch` is native radios in a radiogroup named "Content language" (or `label`), underlined like `LocaleTabs`, and renders nothing for fewer than two locales. `FieldProps` takes `srHint`: in the control's description (`aria-describedby`) but not shown, ignored next to `hint`. `FieldToggle` describes its switch by its description, `hint` (now shown at the end of the switch's row, where it was dropped before), `srHint` and help, all outside the switch's label; a form error replaces that description while it shows. `MediaPicker` takes `hint` and `srHint` and is a group named by its label and described by them.

  The rich text editor's editable area takes its accessible name from the field's label and its description (hint, help, error) from the form field, as Nuxt UI's own inputs do: `RichTextControl` takes a `label`.

### Patch Changes

- 5d53e23: Lists keep every column in view and answer the same way on every screen. `DataTable` cells wrap (long words and paths anywhere) instead of Nuxt UI's one line, so a long title or path no longer pushes the columns after it out of the visible box (a collection with long post titles hid Status and Updated on a 1440 px screen); a column with `nowrap: true` stays on one line (statuses, dates, numbers). The first load shows "Loading…" instead of the empty state; a failed load shows its message with a "Try again" button and no empty state (`errorMessage` sets the message; the `error` slot still replaces both); an empty result while a search or filter is active says "Nothing matches the search or filters." with Reset; clickable rows get the pointer cursor.

  `formatDate` and `formatDateTime` (medium date, short time, the admin locale) format every list and history date: pages, items, revisions, media and the email log. The cms column reads "Updated" as media's does. Pages sort by any column like a collection's items; the users list sorts by status; email templates open on a row click like every other list and name their languages; the email log and template columns follow a language switch.

- 516ae41: The sidebar lists what you can open and keeps your place. A `NavItem` takes `children` (`NavChild`: a message key or a name per admin locale, and route params): the item becomes an expandable group whose entries open its route with their params, drawn as a tree (a line down the side, a rounded branch and a dot into each entry, darker on the current one), and a group opens itself when you are in it and otherwise stays as you left it. cms lists every collection under Collections and every menu under Menus, so their screens lose the row of tab buttons and take the collection's or menu's name as their title. A route's `nav` names the nav entry a screen without one belongs to (`cms.page` → Pages, `cms.item` → Collections, `users.user` → Users, `emails.template` → Email templates), and `useNavTarget()` names the exact entry when the route cannot (an item editor names its collection); the entry stays highlighted and the navbar shows its name on detail screens, where it was empty. Content reads Pages, Collections, Menus, Media, Redirects, Site settings in every host (`order` 10 to 60); a host's own Content item with the default `order` 0 now sorts above Pages, so give it an `order` above 60 to keep it after them. Nav items without a `group` now show next to Dashboard as documented; they were dropped whenever another group existed. The user screen gets a breadcrumb back to Users.

  `Brand` takes `wordmark` (a wide logo that includes the name, shown instead of mark and name in the open sidebar) and `wordmarkDark`, and `logoDark` for the square mark.

- 8f1f383: Every editor saves and asks the same way. `useCloseGuard({ isOpen, close, dirty })` guards a slideover that holds a small record's form: bound as `v-model:open`, `:dismissible` and `@close:prevent`, it makes Cancel, ×, Escape and an outside click ask "Discard unsaved changes?" while the form has unsaved changes and close at once while it has none, and `leave()` asks the same before another row or a new record replaces the form (one question at a time, so its answer applies to the request that asked). `useUnsavedChanges` takes `within` (the element holding a form inside a dialog: Cmd/Ctrl+S saves while that dialog is open, but not behind another dialog over it, such as a delete confirmation) and `guardWhileBusy` (leaving keeps asking while a save of several requests runs, since leaving would cut it short).

  Roles, invitations and redirects open in a slideover instead of a card above the list: the form in the body, its message at the top (success green, failure red), Cancel and the primary action ("Save", "Send the invitation"; Delete for an existing redirect, whose confirmation now says what deleting does) in the footer. Each form registers with `useUnsavedChanges({ bar: false, within })`, so leaving the screen asks and Cmd/Ctrl+S saves it from inside the slideover; a new role or invitation with nothing typed has no unsaved changes, and a role's permissions compare as a set, so unchecking and checking one again is no change. A saved role, a sent invitation or a saved or deleted redirect closes the slideover and says so above the list; Super admin still only explains that it cannot be edited; Import CSV stays in the header. The media details slideover asks the same before it closes or another item opens while alt text or a caption is unsaved, and an upload asks before it starts; that text survives Replace file, Archive and Restore, Cmd/Ctrl+S saves it, and the fields are locked while a request runs.

  The user screen's roles save from the unsaved-changes bar ("Save roles" is gone), and a language change, a deactivation, a reactivation or a refused save no longer resets unsaved role toggles; the admin language still applies at once; messages are green or red. The email template editor saves from the bar: Save stores every language whose subject or body differs from what emails use (its override, else the default), one after another, with the fields locked meanwhile and leaving asking until the last one is stored; a refused language keeps its changes, shows why and opens its tab while the others save, and Discard puts every language back. The per-language Save button is gone; Preview, Send me a test and Reset to default stay, and a language with unsaved changes notes that the test uses the saved wording. "Send this email" still applies at once and now says whether it was saved (a failure turned it back without a word); Reset to default waits in its dialog until done.

- Updated dependencies [5d53e23]
- Updated dependencies [8002758]
- Updated dependencies [516ae41]
- Updated dependencies [8f1f383]
- Updated dependencies [d3f7e8a]
  - @opulonjs/ui@0.2.0
  - @opulonjs/admin@0.2.0
  - @opulonjs/core@0.2.0

## 0.1.0

### Minor Changes

- 9acc196: Add the cms Read API, public and unauthenticated under `/api/cms`: `resolve?path=` answers a page, item, redirect or not-found union per public path (default content locale unprefixed, others prefixed with the locale), `site?locale=` the published settings, menus with resolved hrefs and the system pages map, `collections/:key` published items with paging, sort, `ref` and `ids` filters, and `sitemap.xml` with one `/api/cms/sitemaps/<key>.xml` child per `sitemapSource` contribution (cms contributes `cms.pages` and `cms.items.<collection>` for routed collections). Media ids resolve to `ResolvedMedia` (now a schema in `@opulonjs/media/api`) and link fields to hrefs. Answers carry `Cache-Control` and `Cache-Tag`; publish, unpublish, delete and redirect writes purge the tags after commit, and `workersCachePurge(ctx)` purges them from the Worker's own Workers Cache. `resolveLinks` now returns `{ href, tags }` with public paths, and a default-locale path may no longer start with another locale's prefix.
- 6a1cb67: Add the media library on R2. `media({ maxBytes, widths, imageUrl })` from `@opulonjs/media/server` serves `/api/media`: multipart upload through the Worker into `MediaStorage` (`R2MediaStorage(env.MEDIA_BUCKET)` from the host's infra), a magic-byte allowlist (JPEG, PNG, WebP, AVIF, GIF, PDF; no SVG or video) and a 20 MB default limit, rejected uploads answering `MediaRejected` with a readable message, image dimensions, alt text and captions per content locale, replace (same id, new version and URL, old URL keeps serving), archive and restore (no delete), permissions `media.view`, `media.upload`, `media.archive`, and Audit events for every write. `serveMedia(request, storage)` answers `/media/<id>/<version>/<filename>` with immutable caching; `ImageUrl` builds `/cdn-cgi/image` URLs and `MediaLibrary.resolve(ids, locale)` gives `{ url, alt, caption, width, height, mime, srcset }` for rendering. `@opulonjs/media/admin` adds `mediaAdmin()` (Content > Media) and `MediaPicker`. Core: hosts declare content locales once with `composeServer({ contentLocales })`; modules read them through `ContentLocales`, and `/me` (and the admin's `Me`) now include `contentLocales`.
- fbd8cac: Purge cached Read API answers after media metadata edits, replacements, archive, and restore. Answers include media dependency tags, with a broad media fallback for oversized headers.

  Core now owns a durable cache purge outbox with three attempts, a bounded scheduled sweep, and a 20-second attempt deadline. CMS and media editors see pending and exhausted failures until cached answers expire. Move host imports of `workersCachePurge` to `@opulonjs/core/workers` and custom purge layers from CMS `CachePurge` to core `CachePurger`; adapters must fail on errors or refusals.

  Core exposes sanitized purge status at `GET /api/cache-purges` for permissions declared by producer modules through `cachePurgeStatusAccess`. The CMS status route is removed. Admin exports `CachePurgeNotice`, shared by CMS and media screens.

- fe35a6d: First public release: the seven packages ship together as 0.1.0, proven by the fixture host on real Workers with Hyperdrive, R2 and the cron trigger.

### Patch Changes

- 5abf4a7: The admin's first screen downloads less JavaScript: in the fixture host its first route fetches 920 kB instead of 1110 kB (284 kB instead of 329 kB gzip; CSS unchanged at 203 kB). The data table, the media picker and the typed API client now load with the screens that use them, and the rich text editor loads only when a cms form shows a rich text field. A cms field editor (rich text or a registered widget) that fails to download shows an error with a Reload page action instead of an empty field. `@opulonjs/admin`, `@opulonjs/media` and `@opulonjs/cms` declare `"sideEffects": false`.

  The editor's tiptap and ProseMirror code still forms one chunk over Vite's 500 kB warning unless the host splits it. To opt in, add the new `editorChunkGroup` (from `@opulonjs/admin/vite` or `@opulonjs/ui/vite`) to the admin's Vite config: `build: { rolldownOptions: { output: { codeSplitting: { groups: [editorChunkGroup] } } } }`. The presets themselves add no chunking options.

- 56c8af5: A media item uploaded through `MediaPicker` stays selected when the upload finishes while its cms editor saves, publishes or restores a revision: a disabled picker holds the upload and picks it once enabled, and the editors keep their lock until the response is on screen, through both requests of save-then-publish. The picker also ignores a lookup for a selection that changed meanwhile.

  A `MediaPicker` instance now belongs to one field. A host that reuses one instance for several fields (rebinding `v-model` to another field) must key it by the field, e.g. `<MediaPicker :key="field" v-model="values[field]" />`, so an upload held for one field is dropped with its instance instead of landing in the next one. The cms editors already unmount their fields when the document changes.

- Updated dependencies [2cfa7cb]
- Updated dependencies [5695e71]
- Updated dependencies [5abf4a7]
- Updated dependencies [66b5358]
- Updated dependencies [75a1754]
- Updated dependencies [9b5e748]
- Updated dependencies [9775d9c]
- Updated dependencies [d469616]
- Updated dependencies [6636323]
- Updated dependencies [7a40f65]
- Updated dependencies [e134aff]
- Updated dependencies [989b8f8]
- Updated dependencies [a6b8976]
- Updated dependencies [6a1cb67]
- Updated dependencies [c2e96ad]
- Updated dependencies [82541fe]
- Updated dependencies [358c403]
- Updated dependencies [16f34ba]
- Updated dependencies [16f34ba]
- Updated dependencies [fbd8cac]
- Updated dependencies [0fd36d5]
- Updated dependencies [5f8d9d9]
- Updated dependencies [047f45d]
- Updated dependencies [cdd3b8b]
- Updated dependencies [b19c299]
- Updated dependencies [0832d55]
- Updated dependencies [4847ec7]
- Updated dependencies [5553449]
- Updated dependencies [fe35a6d]
- Updated dependencies [2130809]
  - @opulonjs/core@0.1.0
  - @opulonjs/admin@0.1.0
  - @opulonjs/ui@0.1.0
