# @opulonjs/cms

## 0.12.0

### Minor Changes

- c1b09e9: Editors can list all drafts, or everything hidden from search engines. Content > Pages and every collection list have a Status filter (Draft, Published, Unpublished changes). Pages and the lists of routed collections also have a Search engines filter (Hidden, Not hidden). Hidden means the draft has "Hide from search engines" on in at least one language it is available in. The filters combine with each other, the search, the language filter, sorting and paging.

  - `GET /collections/:collection/items` of the Admin API takes an optional `status` (`draft`, `published` or `changed`) and `noindex` (`true` or `false`).
  - The rows of `GET /pages`, and a page itself, carry `noindex`. **Code that builds a `PageSummary` or a `Page`, such as a test fixture, now needs that field.**
  - `@opulonjs/cms/admin/screens` exports `useStateFilters`, `statusFilter` and `noindexFilter`. A host's own copy of the Pages or Collections screen keeps working and gets the filters when it is copied again.

- 713fe9c: Editors can publish a page that only signed-in staff can open, at its normal address. The page settings have a **Signed-in staff only** switch, which takes effect on publish and is kept in revisions. Staff open the page with the new permission `cms.restricted.view`. For everyone else the address is not found, or answers the redirect that covers it, and links, menus, system page paths and the sitemap leave the page out.

  - **Add `cms.restricted.view` to the roles that should open these pages.** Super admins have it; existing custom roles do not. It gives no access to the admin's cms screens, drafts or cache purge status.
  - `GET /api/cms/restricted?path=` answers such a page to permitted staff, never cached. `resolve` of the site client asks it when the public answer is an uncached not found or redirect, and the nuxt hooks forward the visitor's cookie to that endpoint only. A server-rendered site without the hooks forwards the cookie and keeps the HTML uncached itself (see "Publish a page for signed-in staff only" in the README).
  - **Host code that queries `cms.document` itself, such as a site search, must leave these pages out:** `(published->>'restricted') is distinct from 'true'`. `resolveLinks` leaves them out by default.
  - `PageDocument` has an optional `restricted`, and `PageSummary` a `restricted` that follows the published version, or the draft of an unpublished page. **Code that builds a `PageSummary` or a `Page`, such as a test fixture, now needs that field.**

  No migration. Unpublish these pages before going back to an earlier version, which would serve them to everyone.

### Patch Changes

- @opulonjs/admin@0.12.0
  - @opulonjs/core@0.12.0
  - @opulonjs/media@0.12.0
  - @opulonjs/ui@0.12.0

## 0.11.0

### Minor Changes

- b9590ce: `useHead(buildHead(resolved, site, { origin }))` passes a Nuxt typecheck without a mapping or a cast. `CmsHead` types each `meta` entry as either `{ name, content }` or `{ property, content }` and each `link` entry as either a canonical or an `hreflang` alternate, in mutable arrays. The emitted head is unchanged, and a host that maps the result itself can keep doing so. Code that builds a `CmsHead` itself now has to use those entry shapes and mutable arrays.
- 7db2ddd: A collection's admin list can open in the order of one of its fields: `defaultSort: 'position:asc'` lists booking topics by position. The option takes a text, number, select or custom field that is not localized, and `defineCms` refuses any other. Items without a value come last. A click on a column header still sorts by that column. `GET /collections/<key>/items` in the Admin API uses the same default when the request has no `sort`, and takes `sort=<field>:asc` or `sort=<field>:desc` for that field. A collection without `defaultSort` lists the latest update first, as before.

  `filters` also takes a boolean field: the admin list offers Yes and No, and the Admin API takes `filter=<field>:true` or `filter=<field>:false`. An item without a value counts as No.

- 0da6930: Editors can copy the address of a heading and paste it as a link in another page or item. In the link dialog of a rich text field, each heading under "Headings in this text" has a copy button. It copies the public path of the page or item in the content language being edited, followed by `#<id>`: the published path while the document is published in that language, else the path in the form. A heading saved without an `id` gets one, and the field counts as changed. When the browser refuses clipboard access, the address goes to the dialog's address field to be copied by hand.

  `RichTextControl` and `Field/RichText` take an optional `path`, the public path of the document that holds the text. Without it the button copies `#<id>` alone.

- 5dfdd55: The admin's first load no longer includes the modules' HttpApi groups. In a host without a dashboard widget that calls an API, the first route is about 14 kB gzip smaller. Every `/api` export stays where it was. A host module gets the same effect when its `admin.ts` imports the permission and audit-action lists from a file of their own instead of `api.ts`.
- 7fcdcbf: On the Redirects screen, a save, delete or import that answers after another redirect was opened no longer closes that editor or drops its input. The new editor can be edited at once, the list still refreshes, and the late outcome shows as a toast. A finished import shows its result on the page instead.
- f127989: Editors can link to another page or item, or to one of its headings, without typing an address. The link dialog of a cms rich text field has a search, "Find a page or item". It finds the pages and the items of routed collections that are available in the content language being edited, by title or path. Picking one fills in its public path and lists its `h2` and `h3`; picking a heading adds `#<id>`. The path and the headings are the published ones while the target is published in that language, else the draft's. Headings without a stored `id` are left out, and the dialog says so.

  - `GET /pages` and `GET /collections/:collection/items` of the Admin API take an optional `locale`: titles and paths are in it where the draft is available there. Without it the answers are unchanged. **Code that calls `listPages` on a client of `CmsGroup` now passes a query: `client.listPages({ query: {} })`.** `useContent().listPages()` works as before.
  - `RichTextControl` and `Field/RichText` have a `link-target` slot in the link dialog. Its `pick(href)` puts an address in the address field; Apply stores it.

- 244464c: One Read API request can list a collection across all content locales. `GET /api/cms/collections/people?locale=it&locales=all`, or `cms.collection('people', { locale: 'it', locales: 'all' })` in the site client, also returns the published items that Italian does not offer. Those items carry the default locale's data, or the data of the first content locale that offers them. Each row has `alternates`, the locales that offer the item with its public path in each, so a site can look an item up by its slug or path in either language:

  ```ts
  const { rows } = await cms.collection('people', { locale: 'it', locales: 'all' })
  const person = rows.find((row) => row.alternates?.some((a) => a.path?.endsWith(`/${slug}`)))
  ```

  Without the option the answer is unchanged. No migration.

- adcd397: Menu entries in the public site answer and the menu preview carry `translated`, at every nesting level: `true` when `label` is in the requested locale, `false` when it is the default locale's. A site can use it to hide untranslated entries; the label fallback is unchanged. Code that builds a `ResolvedMenuItem` itself, such as a test fixture, now has to set it.
- dee2ca2: A host can replace a cms admin screen with its own copy through `createAdmin({ overrides })`, for example `cms.collections`. The copy gets the definitions and widgets of `cmsAdmin()`, and the new entry `@opulonjs/cms/admin/screens` exports the composables and form components the cms screens use. An admin module can now have an `install(app)` function, which `createAdmin` calls before the admin mounts.
- 4a4c581: A redirect can cover a path prefix: `/testimonials/*` to `/reviews` sends every path below `/testimonials` to one page, and `/blog/*` to `/news/*` keeps the rest of the address. It works in the Redirects screen, the Admin API and the CSV import. Published pages and exact redirects win over a prefix, and the longer prefix wins. A prefix redirect that would loop is refused as `redirect_loop`. New redirects may use `*` only as the whole last part of a path; a redirect stored earlier with a literal `/*` source keeps matching only that address until it is saved again. No migration.
- 69e36cb: A field can be private: `private: true` on any field of a section type, a collection, the site settings or a list item. The Read API and the page, item and settings previews leave it out, name and value, and it adds no cache tag. A public `sort` by it answers 400 like an unknown field, and a public `ref` does not match it. `SectionData` and `PublicDataOf` leave it out too. The admin shows "Not public" next to its label and edits it as before, and the Admin API reads and writes it. The names, labels, options and page template values in your definitions are still in the admin's JavaScript, which anyone can download, so never put a secret there.

  If you make an existing public field private, answers that are already cached keep its value for up to an hour. Publish the affected pages, items or site settings again to purge them at once.

- a65c0f5: Rich text can hold images from the media library. Turn the `image` format on per field with `fields.richText({ formats: ['image'] })`, or with `defineCms({ richTextFormats: ['image'] })` for the built-in `rich_text` section; a field without it is unchanged. The toolbar's Image button opens the media picker. The stored HTML is `<img data-media="<media id>">`, which an import can write through the Admin API; the sanitizer drops any other image. The Read API, the page previews and the item preview answer `<img>` with `src`, `srcset`, `width`, `height` and the media item's alt text, and the answer carries the item's cache tag. An image whose media item is gone is left out. The site styles the tag: add `max-width: 100%; height: auto`.

  `RichTextControl` and `Field/RichText` take an `image` toolbar tool, a `resolveImage` prop and an `image` slot. `MediaPicker` has a `trigger` slot that replaces its preview and buttons. Its `picked-close` event fires when the dialog closes after a pick, so the caller can choose where the focus goes.

- 2246d90: The Read API can search a collection's published items. `GET /api/cms/collections/posts?locale=it&search=contratto+lavoro`, or `cms.collection('posts', { locale: 'it', search: 'contratto lavoro' })` in the site client, lists the items whose title or rich text holds every word, in any case and also inside a longer word. Items with more of the words in the title come first, then `sort` applies. Paging, `total`, the row shape and the cache tags are those of the list, so a host that searched `cms.document` itself can use the ids of the answer instead.

  A search holds 1 to 10 different words in at most 200 characters; anything else answers 400. A private field is never searched. Without `search` the answer is unchanged. No migration.

- 105ba47: Editors can share a draft with a person who has no admin account. **Share draft**, next to View draft in the page editor and the editor of a routed collection item, copies a link that opens the saved draft on the host site for 7 days, shows when it expires, and revokes it. Whoever may edit the document may share it. A document has one link, and a new one replaces it.

  - `GET /pages/:id/preview` and `GET /items/:id/preview` accept the link's `?token=` in place of a session, for that document only. Any other token gets the answer a request without a session gets, and 429 after 30 wrong ones in a minute from one address. Previews now also carry `X-Robots-Tag: noindex, nofollow`.
  - `POST`, `GET` and `DELETE` on `/pages/:id/share-link` and `/items/:id/share-link` create, describe and revoke the link; an item of a collection that is not routed answers 404 to creating one. Creating and revoking are audited; only a hash of the token is stored.
  - `previewPage` and `previewItem` of the site client take the token as their third argument. **A site has to pass `?token` on from its preview route for shared links to open.** `CmsRequestError` leaves the token out of its `url` and message.
  - The nuxt hooks answer a `?preview&token` request without forwarding the visitor's cookie, never cached publicly, with `Referrer-Policy: no-referrer` and `X-Robots-Tag`. A site without the hooks does the same on its preview route itself, `Cache-Control: private, no-store` on the page's HTML included (see "Share a draft" in the README).

  Migration `0007_preview_link` adds the table `cms.preview_link`.

- 0731edd: The Read API and the site client order a collection list by one of its fields: `sort=date:desc` or `sort=date:asc`, for a text, number, select or custom field that is not localized. A list sorted by its own date field keeps its order when an old item is published again. Items without a value come last in both directions. `newest`, `oldest` and no `sort` answer as before. Any other `sort` is refused with a `CmsInvalid` that names the parameter.
- 0b22f30: `defineCms` checks a page template's links and text patterns on the values the field schemas decode to, as the server does when a page is created. Before, a template whose link field has a transforming schema could pass composition and then fail when an editor picked it, and one whose values are valid only once decoded was refused. A template with the built-in schemas behaves as before.

  The template picker on the Pages screen opens without the failure message of an earlier try.

- de1b292: `fields.text` takes `pattern` and `unique`. A booking topic's URL key that is a lowercase slug and unique in its collection is `fields.text({ label: 'URL key', localized: false, pattern: { regex: /[a-z0-9]+(?:-[a-z0-9]+)*/, message: 'Use lowercase letters, digits and dashes.' }, unique: true })`. The server checks both on create, save, restore and publish, and the admin names the field and the rule in its own language.

  `pattern` works for text fields in collections, section types, site settings and list items, and the whole value must match. `unique` works for a collection's own text fields, counts drafts and published versions, and is per language for a localized field. The Admin API answers 400 `CmsInvalid` with `reason: 'pattern'` or 409 `CmsConflict` with `reason: 'value_taken'`, both with the refused `field`. Stored values that break a newly added rule stay readable and published until the next save of that item. Fields without the options work as before. No migration.

- 3870b58: A page or item path may contain underscores, as in `/practice_areas/italian-real-estate`, so a host can keep such a live URL without a redirect. `/our_office` and `/our-office` are different paths. The hint under the Path field, and the message for a path with any other character, name the allowed ones: lowercase letters, digits, dashes and underscores.

### Patch Changes

- Updated dependencies [0da6930]
- Updated dependencies [129c7fd]
- Updated dependencies [bf5b443]
- Updated dependencies [5dfdd55]
- Updated dependencies [6c2d341]
- Updated dependencies [dad3106]
- Updated dependencies [f127989]
- Updated dependencies [f57109c]
- Updated dependencies [9b88d71]
- Updated dependencies [dee2ca2]
- Updated dependencies [dee2ca2]
- Updated dependencies [a65c0f5]
- Updated dependencies [0a671cb]
  - @opulonjs/ui@0.11.0
  - @opulonjs/admin@0.11.0
  - @opulonjs/core@0.11.0
  - @opulonjs/media@0.11.0

## 0.10.0

### Minor Changes

- f08497d: A rich text heading keeps a stable `id`, and the editor's link dialog offers the headings of the text as link targets. The cms sanitizer now keeps `id` on `h2` and `h3` when it is 1 to 64 letters, digits, `-` or `_` and not already used in the field value; any other `id` is dropped. A link `href="#<id>"` is stored as before. In the cms admin the editor gives a new heading an id such as `h-3fa9c2d1`, keeps it when the heading is reworded, and gives older headings one when their field is next edited. `CmsRichText` outputs the stored ids, so the link scrolls with no host code. Stored content is not migrated and renders unchanged until then. `RichTextControl` and `FieldRichText` take a new `headingIds` prop, off by default, for hosts whose own sanitizer keeps `id` on headings; the kit text has a new `linkHeadings` string.
- a378d29: A rich text link can open in a new tab: the link popover of `RichTextControl` has an "Open in new tab" switch (English, Slovak, Italian), and cms keeps `target="_blank"` on such a link when it saves, always with `rel="noopener noreferrer"`. Any other `target` and any `rel` sent with the HTML are dropped; a link without the option is stored as before. The editor no longer writes Tiptap's default `target` and `rel` on every link. `RichTextControl` takes `:new-tab-links="false"` to hide the switch; the email template editor does, since an email body keeps only `href`.

### Patch Changes

- Updated dependencies [f08497d]
- Updated dependencies [a378d29]
- Updated dependencies [ab3de1a]
  - @opulonjs/ui@0.10.0
  - @opulonjs/admin@0.10.0
  - @opulonjs/media@0.10.0
  - @opulonjs/core@0.10.0

## 0.9.0

### Minor Changes

- b1a0759: The editor of a page and of a routed collection item has View live and View draft links in its header, opening the site in a new tab. View draft uses `preview.url` with the saved draft's path. View live uses the new `cmsAdmin({ live: { url } })` option with the published path, and shows only while the document is published in the chosen content language. Both functions now also receive `collection`, the collection key of an item, unset for a page; the argument type is exported as `CmsUrlTarget` and the option type as `CmsLiveOptions`. A URL that is not `http(s)` shows no link. Status, the links, Publish and a More actions menu holding Unpublish and Delete form one row; site settings and menus get the same menu for Unpublish.

### Patch Changes

- Updated dependencies [a90a285]
  - @opulonjs/media@0.9.0
  - @opulonjs/admin@0.9.0
  - @opulonjs/core@0.9.0
  - @opulonjs/ui@0.9.0

## 0.8.0

### Minor Changes

- 3567e49: A redirect target can carry a query string: `/book` → `/booking?topic=citizenship&step=consultant`, in the admin Redirects screen, the CSV import and the redirects API. `from` stays an exact path. The query is stored as written (no decoding or re-encoding) after the canonical path, in the same column, so there is no migration; it must not be empty or hold whitespace, a control character, `#` or `\`, and path plus query stay within 1,024 characters. A fragment is still refused. Loops and chains compare the path only: `/a` → `/a?x=1` is a loop, and a chain keeps the query of its end, or the earlier one when the end has none (`/a` → `/b?x=1` with `/b` → `/c` is `/a` → `/c?x=1`). A write that would leave any redirect of a chain with a target longer than 1,024 characters is refused with the new `CmsConflict` reason `redirect_too_long`, naming that redirect's `from`: creating or editing a redirect, a CSV row (a row error), and publishing a page whose path change would do it (nothing is published). A redirect to a page keeps its query when the page's path changes. A `from` or `to` that is not a path is refused with `reason: 'not_a_path'` and `value` (what was written, at most 200 characters) on `CmsInvalid` and on the CSV import's row errors, next to the English `message`; the Redirects screen shows that refusal, with the value, in the admin's language (`cms.redirects.notAPath`, in en, it and sk). The Read API's `resolve` answers `to` with the locale prefix on the path and the query unchanged. The visitor's own query is not merged in: a host that wants to pass it on merges it with the target's when it sends the redirect.

### Patch Changes

- 0abc228: The rich text editor's toolbar stays in view while a long text scrolls, and wraps instead of running off a narrow column. On the cms page editor, the inputs column next to the preview can be dragged wider; the width is remembered in the browser.
- Updated dependencies [0abc228]
  - @opulonjs/ui@0.8.0
  - @opulonjs/admin@0.8.0
  - @opulonjs/media@0.8.0
  - @opulonjs/core@0.8.0

## 0.7.0

### Minor Changes

- 96669fc: A rich text format can carry named colours. `fields.richText({ formats })` and `defineCms({ richTextFormats })` take `{ format: 'textColor' | 'highlight', colors }` next to the bare `'highlight'`, where a colour is `{ name, label, preview }` (`RichTextColor`). The field's editor gets one button per colour format after Strikethrough. It opens a list of the colours by label, with a swatch and a Remove colour action. Save stores `<span data-color="name">` for text colour and `<mark data-color="name">` for highlight, with no `style`, `class` or colour value. A name the field does not allow drops the tag and keeps its text. A bare `<mark>` stays valid in a field that names highlight colours. `preview` is a CSS colour used only in the admin. The packages ship no CSS for `mark` or `span[data-color]`: the public site maps the names to its tokens. Definitions throw at load for a name outside `[a-z][a-z0-9-]*`, a name repeated in one list, and a format named twice in one field. `formats: ['highlight']` and `sanitizeRichText` behave as before. `RichTextFormat` is now a union, so host code that reads `field.formats` as strings must handle the object entries. In `@opulonjs/ui`, the `toolbar` prop of `RichTextControl` and `Field/RichText` takes `RichTextTool`: a `RichTextButton` or a `RichTextColorTool` (`{ format, colors }` with string labels). `@opulonjs/ui` now depends on `@tiptap/core` for the two colour marks.
- ca656c1: A host can turn on extra rich text formats per field. One ships: `highlight`, a bare `<mark>`. `fields.richText({ formats: ['highlight'] })` adds a Highlight button after Strikethrough in that field's editor and makes Save keep `<mark>`, without any attribute. `defineCms({ richTextFormats: ['highlight'] })` does the same for the built-in `rich_text` section. A field without the option keeps today's toolbar and sanitizer output, so `<mark>` is dropped there and its text kept. `sanitizeRichText` from `@opulonjs/cms/server` is unchanged: it keeps no extra format. In `@opulonjs/ui`, `RichTextButton` gains `'highlight'`, which is not in `defaultRichTextToolbar`; `RichTextControl` loads the highlight mark only when its toolbar has the button. `@opulonjs/ui` now depends on `@tiptap/extension-highlight`. The packages ship no CSS for `mark`: the public site styles it.

### Patch Changes

- b0885d6: A page rendered through `cmsNitroPlugin` makes all its cms reads over one Worker runtime, so one database pool, instead of building a runtime and opening a new database connection for every read. The plugin marks the reads of one answered request with `ctx.sharedUntil`, a new optional field of `WorkerContext`: `createWorker`'s `fetch` serves every call carrying the same promise from one runtime and disposes it, after draining Background work, once the promise settles. A call without `sharedUntil` builds and disposes its own runtime as before, as do reads through `cmsNitroHooks` installed without the plugin.
- Updated dependencies [b0885d6]
- Updated dependencies [96669fc]
- Updated dependencies [ca656c1]
  - @opulonjs/core@0.7.0
  - @opulonjs/ui@0.7.0
  - @opulonjs/admin@0.7.0
  - @opulonjs/media@0.7.0

## 0.6.0

### Minor Changes

- f1b131e: An editor can hide a page section from the public site without deleting it. Every section in the page editor has a "Hide on the site" switch, and the outline marks a hidden section. `Section` gains an optional `hidden` key, stored only when true, so existing sections stay visible and a section shown again leaves the page in sync with its published version. The Read API's `resolve()` leaves hidden sections out. The page preview keeps them with `hidden: true`, and `CmsSections` renders their root with `data-cms-hidden` and one `<style>` that marks them as hidden. Hiding is a draft change: it reaches the site on publish and discarding the draft undoes it.

### Patch Changes

- @opulonjs/admin@0.6.0
  - @opulonjs/core@0.6.0
  - @opulonjs/media@0.6.0
  - @opulonjs/ui@0.6.0

## 0.5.1

### Patch Changes

- db9ec4e: A page preview now gives section components the shape the Read API gives them. `GET /pages/:id/preview` and the admin's live preview resolve media fields to `ResolvedMedia` (null when gone) and link fields to `ResolvedLink` with `href`, at the top level and inside list items, through the Read API's resolver. Before, the preview held media ids and links without `href`, so a component typed with `SectionData` broke or showed raw values there. Sections of a type the host removed are left out, as on the public page.

  The live preview sends the unsaved draft to the new `POST /pages/:id/preview` (permission `cms.pages.view`), which renders it as the GET renders the saved draft, and posts the answer to the frame. When that request fails, the pane says so and the frame keeps the last draft it got.

- @opulonjs/admin@0.5.1
  - @opulonjs/core@0.5.1
  - @opulonjs/media@0.5.1
  - @opulonjs/ui@0.5.1

## 0.5.0

### Minor Changes

- 6c70812: A host chooses the admin languages: `createAdmin({ locales: ['en', 'it'], defaultLocale: 'it' })`. The language menu, the language picker on the account and user screens, Nuxt UI's own texts and the kit's texts follow that list; a user whose saved language is not offered gets the default. With one language offered the language menu is hidden. Without `locales` the admin offers English and Slovak as before. `createAdmin` throws when `defaultLocale` is not one of the offered languages. Before sign-in the page is marked with the language it shows (`<html lang>`): the default language on a fresh start, the language the user had after a sign-out. It shows English for a text the auth module's catalog lacks.

  The packages ship Italian catalogs next to English and Slovak for the shell, the kit and the users, cms, emails and media modules. `@opulonjs/ui` exports `nuxtUiIt`; `useAdmin().locales` holds the offered list.

  An admin module needs only an English catalog: `defineAdminModule({ messages: { en } })`. Other languages are optional and may be partial, and a text a language lacks is shown in English. `defineAdminModule` returns the loaders it was given as present (`module.messages.sk()` still compiles for a module that has `sk`), and accepts a named interface of loaders. The type check that a second catalog labels every permission and audit action is gone; only the English catalog must label them.

- 4db3d25: Add a list field: `fields.list({ label, item, min, max })` holds repeated items in a section type, a collection or the site settings. An item is made of any field kind except a list, each localized or not. A list is stored as `[{ id, data }]`, and the server keeps item ids across saves, reorders and revisions. Editors add, remove and reorder items in the admin with buttons or by dragging, and the live preview follows. A save refuses more than `max` items (100 when unset); publishing needs at least `min` items and every item's required fields in each available locale or the default one. The Read API returns the items in one locale with media and links resolved like top-level fields. A page preview has the same items with media ids and links as stored, as for top-level fields. `SectionData<typeof definitions, 'cards'>` and `PublicDataOf<Group>` from `@opulonjs/cms/site` type a component's `data` from the definitions, list items included. `Field` has a second type parameter, its kind, and `FieldKind` has a new member `list`: a host widget or helper that switches over every kind needs a `list` case.
- 8299be0: Page and routed-item SEO has three optional fields per content locale: keywords, a canonical URL (an http(s) URL or a site path) and JSON-LD structured data, checked as JSON on save. They draft, publish and keep revisions like the other SEO fields, and the Read API returns them in `seo`. `buildHead` writes a `keywords` meta tag, uses the canonical override for the canonical link and `og:url`, and returns the JSON-LD as `script` entries of type `application/ld+json`, escaped so the content cannot close its script tag. A host adds its own structured data with the `jsonLd` option of `buildHead`. When the site settings hold an X (Twitter) handle, `buildHead` adds `twitter:card`, `twitter:site`, `twitter:title`, `twitter:description` and `twitter:image`. A page that sets none of the new fields, on a site without a handle, gets the same head as before.

### Patch Changes

- Updated dependencies [6c70812]
- Updated dependencies [0ad9cc4]
- Updated dependencies [49cbf90]
- Updated dependencies [15ed652]
- Updated dependencies [46d314a]
- Updated dependencies [f69140b]
  - @opulonjs/admin@0.5.0
  - @opulonjs/ui@0.5.0
  - @opulonjs/media@0.5.0
  - @opulonjs/core@0.5.0

## 0.4.0

### Minor Changes

- dfceb9c: Editors publish a page or collection item in only some content locales. The page editor (page settings) and the item editor show one Languages control, a checkbox per content locale, for routed and unrouted collections alike; it replaces the per-locale "Available in this language" switch. A host with one content locale gets a single "Available on the website" checkbox. A routed document still needs a path in each locale it is available in.

  Unrouted items are now available per locale too. A locale an unrouted item's write does not name is available, so `POST /collections/:collection/items` with `locales: {}` makes it available everywhere, as before. The Read API's `GET /collections/:collection?locale=` lists an unrouted item only in the locales its published document is available in; routed items keep the published-path rule. Migration `0006_unrouted_items_available` marks every stored locale of the host's unrouted collections' items available, in draft, published and revisions alike, so their status does not change and a restored revision stays listed.

  `PageSummary` and `ItemSummary` gain `locales`: the content locales the draft is available in, in content-locale order. A row's `title` and `path` come from its list locale: the default locale when the draft is available there, else its first available locale. `path` is the public path in that locale (`/it/contatti`), so an Italian-only page lists with its Italian title instead of "Untitled". Search and sort in `GET /collections/:collection/items` use these values. The Pages and collection lists show a Languages column with a chip per available locale and a Language filter (hosts with several content locales). `GET /collections/:collection/items` takes `availableIn=<locale>`: items whose draft is available there; a value that is not a content locale answers 400 `CmsInvalid`.

  Publishing checks required localized fields in each locale the document is available in (the default locale when it is available in none); a value in the default locale fills any of them, as the Read API falls back to it. A document available in the default locale is checked as before. Site settings keep the default-locale check.

### Patch Changes

- @opulonjs/admin@0.4.0
  - @opulonjs/core@0.4.0
  - @opulonjs/media@0.4.0
  - @opulonjs/ui@0.4.0

## 0.3.0

### Minor Changes

- a5cebc6: A collection's admin list can be filtered by its reference and select fields. Name them in the collection definition (`filters: ['categories']`); `defineCms` refuses a name that is not a reference or select field of the collection. The Collections screen then shows one filter per named field above the table, labelled with the field's label: a select offers its options, a reference the first 100 items of its collection by title. Choosing a value reloads the list from page 1, with search, sort, paging and the total limited to the matching items; Reset clears it. Collections without `filters` look and behave as before.

  `GET /collections/:collection/items` takes `filter=<field>:<value>`, repeatable (at most 20, all must match): items whose draft field holds the value, a referenced item id or a select option. A field the collection's `filters` does not name answers 400 `CmsInvalid`.

### Patch Changes

- @opulonjs/admin@0.3.0
  - @opulonjs/core@0.3.0
  - @opulonjs/media@0.3.0
  - @opulonjs/ui@0.3.0

## 0.2.0

### Minor Changes

- 8002758: One language switch per editor instead of a tab strip on every field. While the host has more than one content locale, the page, item, site settings and menu editors show `LocaleSwitch` ("Content language", the language names from `languageName`) above the form, and every localized field, the path, availability and SEO of a page or routed item, and every menu entry's label show the chosen language; the other languages' controls stay mounted and hidden, so nothing typed in them is lost and focus can reach them. The language last chosen holds for every cms editor of the admin until the page reloads, which starts on the first content locale again. Each label shows once (the legend that repeated it is gone). With several content locales a field every language shares says "All languages" next to its label, and a localized control's description names its language for screen readers only (the switch shows it); with one locale there is no switch and neither. The page editor's switch and its preview language are one value: changing either changes both, and a click in the preview turns the editor to the preview's language before focusing the field. A save or publish the server refuses for a value of one language turns the editor to that language, read from the message (`at ["title"]["it"]`, "The it path …", "… is required in en.", "… needs a label in en."). The revision shown under an editor follows its language and has its own switch over the content locales and any other locale its snapshot holds; a language the snapshot lacks shows empty, and one only the snapshot holds is chosen in the revision alone, leaving the editor's language as it was. Stored data, the API and form field names are unchanged.

  Host field widgets now receive `hint`: "All languages" on a field every language shares while there are several content locales, unset otherwise. Declare it (`hint?: string` in `defineProps`) and show it next to the label, as `CmsWidgetProps` documents; a widget that does not declare it, and keeps `inheritAttrs`, gets it as a `hint` attribute on its root element. A localized widget gets no language: the built-in ones read it out through `srHint`.

  `LocaleSwitch` is native radios in a radiogroup named "Content language" (or `label`), underlined like `LocaleTabs`, and renders nothing for fewer than two locales. `FieldProps` takes `srHint`: in the control's description (`aria-describedby`) but not shown, ignored next to `hint`. `FieldToggle` describes its switch by its description, `hint` (now shown at the end of the switch's row, where it was dropped before), `srHint` and help, all outside the switch's label; a form error replaces that description while it shows. `MediaPicker` takes `hint` and `srHint` and is a group named by its label and described by them.

  The rich text editor's editable area takes its accessible name from the field's label and its description (hint, help, error) from the form field, as Nuxt UI's own inputs do: `RichTextControl` takes a `label`.

- 516ae41: The sidebar lists what you can open and keeps your place. A `NavItem` takes `children` (`NavChild`: a message key or a name per admin locale, and route params): the item becomes an expandable group whose entries open its route with their params, drawn as a tree (a line down the side, a rounded branch and a dot into each entry, darker on the current one), and a group opens itself when you are in it and otherwise stays as you left it. cms lists every collection under Collections and every menu under Menus, so their screens lose the row of tab buttons and take the collection's or menu's name as their title. A route's `nav` names the nav entry a screen without one belongs to (`cms.page` → Pages, `cms.item` → Collections, `users.user` → Users, `emails.template` → Email templates), and `useNavTarget()` names the exact entry when the route cannot (an item editor names its collection); the entry stays highlighted and the navbar shows its name on detail screens, where it was empty. Content reads Pages, Collections, Menus, Media, Redirects, Site settings in every host (`order` 10 to 60); a host's own Content item with the default `order` 0 now sorts above Pages, so give it an `order` above 60 to keep it after them. Nav items without a `group` now show next to Dashboard as documented; they were dropped whenever another group existed. The user screen gets a breadcrumb back to Users.

  `Brand` takes `wordmark` (a wide logo that includes the name, shown instead of mark and name in the open sidebar) and `wordmarkDark`, and `logoDark` for the square mark.

- d3f7e8a: Unsaved changes are never missed. `useUnsavedChanges({ current, saved, save, discard, busy?, saveLabel?, bar? })` registers an editor with the shell: while what is on screen differs from what was saved (`sameContent`: empty values a form writes on its own, `null`, `''`, `false`, `[]` and `{}`, do not count), the shell shows `UnsavedChangesBar` under the screen (always in view) with "Unsaved changes", Discard (asks first, then puts the saved values back without a request) and the editor's Save; Cmd/Ctrl+S saves (not behind an open dialog); a polite live region announces the bar; leaving for another path, signing out or reloading asks "Discard unsaved changes?" once (not for a redirect a guard starts, not after the session ended, not while the editor's own save is in flight, which carries its changes); the new-version Reload asks too. `useLeaveGuard(dirty)` adds state that saves on its own (a widget) to the guard without the bar; `confirmDiscard()` asks before an in-screen switch replaces edits.

  The page, item, site settings and menu editors use it: "Save draft" moves from the header to the bar, and the header keeps the status, Publish (saves what is on screen first), Unpublish and Delete. The page editor uses `PublishActions` like the others. Unpublish asks first ("Take it off the website?") and no longer replaces edits on screen with the saved draft. The cache-purge notice sits under the header on every editor.

### Patch Changes

- 5d53e23: Lists keep every column in view and answer the same way on every screen. `DataTable` cells wrap (long words and paths anywhere) instead of Nuxt UI's one line, so a long title or path no longer pushes the columns after it out of the visible box (a collection with long post titles hid Status and Updated on a 1440 px screen); a column with `nowrap: true` stays on one line (statuses, dates, numbers). The first load shows "Loading…" instead of the empty state; a failed load shows its message with a "Try again" button and no empty state (`errorMessage` sets the message; the `error` slot still replaces both); an empty result while a search or filter is active says "Nothing matches the search or filters." with Reset; clickable rows get the pointer cursor.

  `formatDate` and `formatDateTime` (medium date, short time, the admin locale) format every list and history date: pages, items, revisions, media and the email log. The cms column reads "Updated" as media's does. Pages sort by any column like a collection's items; the users list sorts by status; email templates open on a row click like every other list and name their languages; the email log and template columns follow a language switch.

- 8f1f383: Every editor saves and asks the same way. `useCloseGuard({ isOpen, close, dirty })` guards a slideover that holds a small record's form: bound as `v-model:open`, `:dismissible` and `@close:prevent`, it makes Cancel, ×, Escape and an outside click ask "Discard unsaved changes?" while the form has unsaved changes and close at once while it has none, and `leave()` asks the same before another row or a new record replaces the form (one question at a time, so its answer applies to the request that asked). `useUnsavedChanges` takes `within` (the element holding a form inside a dialog: Cmd/Ctrl+S saves while that dialog is open, but not behind another dialog over it, such as a delete confirmation) and `guardWhileBusy` (leaving keeps asking while a save of several requests runs, since leaving would cut it short).

  Roles, invitations and redirects open in a slideover instead of a card above the list: the form in the body, its message at the top (success green, failure red), Cancel and the primary action ("Save", "Send the invitation"; Delete for an existing redirect, whose confirmation now says what deleting does) in the footer. Each form registers with `useUnsavedChanges({ bar: false, within })`, so leaving the screen asks and Cmd/Ctrl+S saves it from inside the slideover; a new role or invitation with nothing typed has no unsaved changes, and a role's permissions compare as a set, so unchecking and checking one again is no change. A saved role, a sent invitation or a saved or deleted redirect closes the slideover and says so above the list; Super admin still only explains that it cannot be edited; Import CSV stays in the header. The media details slideover asks the same before it closes or another item opens while alt text or a caption is unsaved, and an upload asks before it starts; that text survives Replace file, Archive and Restore, Cmd/Ctrl+S saves it, and the fields are locked while a request runs.

  The user screen's roles save from the unsaved-changes bar ("Save roles" is gone), and a language change, a deactivation, a reactivation or a refused save no longer resets unsaved role toggles; the admin language still applies at once; messages are green or red. The email template editor saves from the bar: Save stores every language whose subject or body differs from what emails use (its override, else the default), one after another, with the fields locked meanwhile and leaving asking until the last one is stored; a refused language keeps its changes, shows why and opens its tab while the others save, and Discard puts every language back. The per-language Save button is gone; Preview, Send me a test and Reset to default stay, and a language with unsaved changes notes that the test uses the saved wording. "Send this email" still applies at once and now says whether it was saved (a failure turned it back without a word); Reset to default waits in its dialog until done.

- Updated dependencies [5d53e23]
- Updated dependencies [8002758]
- Updated dependencies [516ae41]
- Updated dependencies [8f1f383]
- Updated dependencies [d3f7e8a]
  - @opulonjs/ui@0.2.0
  - @opulonjs/media@0.2.0
  - @opulonjs/admin@0.2.0
  - @opulonjs/core@0.2.0

## 0.1.0

### Minor Changes

- a8834b3: Add collections, site settings and menus. `defineCms` now takes `collections` (fields, optional `routed` for items with their own path, availability and SEO per content locale, optional `titleField`), `settings` (host fields added to the built-in global SEO fields `siteName`, `titleTemplate`, `defaultImage`, `twitterHandle`) and `menus` (by key, nesting `depth` 1 to 3). New field kinds: `fields.link` (a page, an item, a system page or a URL, stored as the reference) and `fields.reference({ collection, many })`. Items, the site settings and each menu hold a draft and a published document like pages, with preview, publish/unpublish, a revision per publish and Audit events (`cms.item.*`, `cms.settings.*`, `cms.menu.*`). Routed items share the URL space with pages, so a path change on publish leaves a redirect behind. Publishing purges `cms:item:<id>` + `cms:collection:<key>` (items) and `cms:site` (settings, menus). Admin screens under Content > Collections, Menus and Site settings; permissions `cms.collections.view|edit|publish` and `cms.site.view|edit|publish`. `@opulonjs/cms/server` exports `Items`, `Settings`, `Menus` and `resolveLinks(links, locale)` for the Read API.
- 1279fe7: Add page templates. `defineCms` takes `templates` by key: a `label`, an optional `description` and the `sections` a new page starts with, in order, each with its section `type` and optional `data` in the stored shape (localized fields hold `{ [locale]: value }`). `defineCms` throws when a template would make `pages.create` fail: an unknown section type, data that does not decode against the type's fields (unknown fields included), more than 200 sections, or a link that a page refuses (a URL that is not http(s), `mailto:`, `tel:`, a site path or a fragment, an unknown system page, or a page or item id that is not a uuid). TypeScript also rejects an unknown section type. When the host defines templates, Content > Pages "New page" opens a picker with "Blank page" and every template, and the new page starts with the chosen template's sections. Without templates, "New page" creates a blank page in one click as before. Media ids are per database, so a template can only prefill an image whose id the host seeds.
- 2115e60: Add `@opulonjs/cms` pages. A host declares section types and system pages once with `defineCms({ sections, systemPages })` and the `fields` builders (`text`, `textarea`, `richText`, `number`, `select`, `boolean`, `media`, `custom`: an Effect Schema per value plus admin metadata; text kinds are localized per content locale) from `@opulonjs/cms/api`, and passes the same file to `cms({ definitions })` (`@opulonjs/cms/server`) and `cmsAdmin({ definitions, widgets })` (`@opulonjs/cms/admin`). cms ships the `rich_text` section type, sanitized server-side against a restricted allowlist. Pages hold a draft and a published JSON document with a path, availability and SEO per content locale; the server validates drafts against the definitions, keeps paths unique per locale, and on publish checks required fields, records a revision, writes the `cms.page.published` Audit event with its `revisionId` and purges the page's Cache-Tag after commit (`CachePurge`, a no-op until the host provides one). Unpublish and delete are audited too; system pages cannot be deleted. Preview (`GET /api/cms/pages/:id/preview?locale=`) returns the draft in one locale, permission-checked and `private, no-store`. Permissions: `cms.pages.view`, `cms.pages.edit`, `cms.pages.publish`. `cmsAdmin` adds Content > Pages with forms generated from the definitions (locale tabs, `MediaPicker` for media fields) and fails at composition when a field names an unregistered widget. Requires `vue-router` as a peer (the admin shell's router).
- 9acc196: Add the cms Read API, public and unauthenticated under `/api/cms`: `resolve?path=` answers a page, item, redirect or not-found union per public path (default content locale unprefixed, others prefixed with the locale), `site?locale=` the published settings, menus with resolved hrefs and the system pages map, `collections/:key` published items with paging, sort, `ref` and `ids` filters, and `sitemap.xml` with one `/api/cms/sitemaps/<key>.xml` child per `sitemapSource` contribution (cms contributes `cms.pages` and `cms.items.<collection>` for routed collections). Media ids resolve to `ResolvedMedia` (now a schema in `@opulonjs/media/api`) and link fields to hrefs. Answers carry `Cache-Control` and `Cache-Tag`; publish, unpublish, delete and redirect writes purge the tags after commit, and `workersCachePurge(ctx)` purges them from the Worker's own Workers Cache. `resolveLinks` now returns `{ href, tags }` with public paths, and a default-locale path may no longer start with another locale's prefix.
- 18247cd: Add cms redirects: exact-path rules per content locale (`from` → `to`, 301 or 302, trailing slash ignored). Publishing a page whose path changed redirects the old path to the new one in the same transaction, and drops redirects from paths the page now answers at. The set stays flat: a redirect onto a redirected path points at its final target, and loops, repeated `from` paths and `from` paths of published pages are refused (409). Editors manage redirects under Content > Redirects and import a CSV file with a `from,to[,status][,locale]` header (at most 5,000 rows, 1 MB), getting created / skipped / per-row errors back. Every write is an Audit event (`cms.redirect.created`, `updated`, `deleted`, `imported`). Permissions: `cms.redirects.view`, `cms.redirects.edit`. `Redirects.lookup(locale, path)` from `@opulonjs/cms/server` returns the redirect for a request path, for the Read API.
- 0e12f3b: Add revision history, snapshot views, and audited draft restore for pages, collection items, site settings, and menus. Restoring requires the document's publish permission; publishing remains a separate action.
- b1d7be7: Add `@opulonjs/cms/site` for a host's public site, without Effect in its bundle: `createCmsClient({ fetch, baseUrl })` reads `resolve`, `site`, `collection` and the editor-only `previewPage`/`previewItem` as the Read API's JSON types; `buildHead` builds the `useHead` input (title template, description, OG with the default image fallback, noindex, absolute canonical, hreflang and `x-default`); `systemPageLink`, `menu` and `localeLinks` cover links and the locale switcher; `<CmsSections>` renders sections from a `sectionComponents<typeof definitions>({...})` map that must cover every section type, with `CmsRichText` for `rich_text`. Add `@opulonjs/cms/site/nuxt`: `cmsNitroHooks(worker)` gives SSR on Workers an in-process cms fetch and copies the Read API's Cache-Tags onto the HTML (`?preview` forwards the editor's cookie and answers `private, no-store`), and `useCmsClient()` picks that fetch during SSR and the real one in the browser. `nuxt` is an optional peer.
- 16f34ba: Page, sort and search users and collection items on the server. Reference fields use the shared searchable table, retain selected items across pages, and discard stale loads; saved references that were deleted or are not item IDs show as missing and stay removable. Item links pick a collection, then search its items, instead of listing every item in one select; removing the target clears the link. Users list responses now include a total and both list endpoints default to 25 rows with a 100-row maximum and bounded offsets. Both lists take `page`, `perPage`, `search`, `sort` and `direction`; the items list also takes `ids` (up to 100 comma-separated item IDs) and the users list `id` (one user).

  Breaking changes for API consumers:

  - `GET /cms/collections/{collection}/items` and `GET /users/users` (under the host's API prefix, `/api` by default) now return one page, 25 rows by default, instead of every row. Request further pages (`page`, `perPage` up to 100) to read them all.
  - The server services `Items.list(collection, query)` (`@opulonjs/cms/server`) and `UserManagement.users(query)` (`@opulonjs/users/server`) now take a required `query` and return one page with its `total`. Calls without a query, such as `Items.list('posts')`, no longer type-check and fail at runtime.

- fbd8cac: Purge cached Read API answers after media metadata edits, replacements, archive, and restore. Answers include media dependency tags, with a broad media fallback for oversized headers.

  Core now owns a durable cache purge outbox with three attempts, a bounded scheduled sweep, and a 20-second attempt deadline. CMS and media editors see pending and exhausted failures until cached answers expire. Move host imports of `workersCachePurge` to `@opulonjs/core/workers` and custom purge layers from CMS `CachePurge` to core `CachePurger`; adapters must fail on errors or refusals.

  Core exposes sanitized purge status at `GET /api/cache-purges` for permissions declared by producer modules through `cachePurgeStatusAccess`. The CMS status route is removed. Admin exports `CachePurgeNotice`, shared by CMS and media screens.

- 5f8d9d9: Two editors on the same page, item, site settings or menu no longer overwrite each other's draft. Every document now carries a `version` that every draft write (save, publish, revision restore) advances. Saving, publishing or restoring a revision names the version the editor loaded; when the draft changed meanwhile, the request answers 409 `CmsConflict` with reason `draft_changed` and changes nothing. The admin keeps the editor's unsaved input on screen, says the draft changed, and offers to reload it. While a save, publish or restore is in flight the editor form is locked (fields, rich text and reference pickers), so nothing typed can be replaced by the response. Once the request ends, focus returns to the control that had it, or to the form itself when that control is gone or hidden. `RichTextControl` now follows its `disabled` prop after mount and announces it as `aria-disabled`.

  Breaking changes for API consumers:

  - `PUT /cms/pages/{id}/draft`, `POST /cms/pages/{id}/publish`, `PUT /cms/items/{id}/draft`, `POST /cms/items/{id}/publish`, `PUT /cms/settings/draft`, `POST /cms/settings/publish`, `PUT /cms/menus/{key}/draft`, `POST /cms/menus/{key}/publish` and the four `POST .../revisions/{revisionId}/restore` endpoints (under the host's API prefix, `/api` by default) require a `version` query parameter: the `version` of the document as last read. Without it they answer 400. Read the document first, or use the document the previous save, publish or restore returned.
  - `Page`, `PageSummary`, `Item`, `ItemSummary`, `SiteSettings`, `Menu` and `MenuSummary` have a new `version` field.
  - The server services `Pages.saveDraft(id, version, draft)`, `Pages.publish(id, version)`, `Items.saveDraft(id, version, draft)`, `Items.publish(id, version)`, `Settings.saveDraft(version, draft)`, `Settings.publish(version)`, `Menus.saveDraft(key, version, draft)`, `Menus.publish(key, version)` and every `restoreRevision(..., revisionId, version)` (`@opulonjs/cms/server`) take the loaded version. `Settings` and `Menus` saves, publishes and restores can now fail with `CmsConflict`.
  - Migration `0005_document_version` adds `cms.document.version`; run `opulon migrate` before deploying.

- b19c299: Edit pages in three panes: the page settings and the ordered section list on the left (select, add, move, remove), a live preview of the unsaved draft in the middle, and the inputs of the selected section or the page settings on the right. The layout follows the editor's own width: three panes when they fit, the preview beside the outline and inputs on medium widths (a 1024 px screen with the sidebar), one stacked column on narrow screens. Pass `cmsAdmin({ preview: { url } })` to show the host site's page in the preview frame; without it the editor has two panes. Clicking a section in the preview selects it and focuses its input (the input of the field a `data-cms-field` element names) in the language the preview shows. `@opulonjs/cms/site` exports `useCmsLivePreview(initial, { adminOrigin })`, which renders the draft the admin posts for the same page and reports clicks; it accepts messages only from `adminOrigin`, only inside a frame on a `?preview` page, and does nothing without an origin; section markers and click handling start once the admin posts a draft of the page shown; when the URL loses `?preview` or a reactive `adminOrigin` goes away, it drops the draft and stops. In live mode `CmsSections` marks each section root with `data-cms-section`. The admin builds the preview with the same code as `GET /pages/:id/preview` from the draft cleaned as Save cleans it (rich text sanitized, URL links and SEO text trimmed, empty values dropped, URL links Save would refuse left out); nothing is saved until Save or Publish.

  `LocaleTabs` takes an optional `v-model` with the locale whose tab is shown.

- fe35a6d: First public release: the seven packages ship together as 0.1.0, proven by the fixture host on real Workers with Hyperdrive, R2 and the cron trigger.
- 2130809: Breaking: the cms purges cached answers from the Worker's own Workers Cache instead of the zone cache, which never held a Worker's responses. `cloudflareCachePurge()` and its `CMS_CLOUDFLARE_ZONE_ID` / `CMS_CLOUDFLARE_API_TOKEN` settings are gone; put `workersCachePurge(ctx)` in `infra` and set `"cache": { "enabled": true }` in the Wrangler config. A purge also clears a Nuxt site's HTML when it runs in the same Worker and calls the API in-process. A purge refused by the rate limit is retried twice, 12 seconds apart, and Read API answers now carry `s-maxage=3600` (was a day), so a lost purge leaves them stale for an hour at most. On Workers, a Nuxt page is cached publicly only when it calls the new `useCmsPublicPage()` during its render and every cms read was public; every other answer without a Cache-Control, however it was sent, gets `private, no-store` from the new `cmsNitroPlugin(worker)` (`export default defineNitroPlugin(cmsNitroPlugin(worker))`, which replaces wiring `cmsNitroHooks` by hand and throws at setup on a Nitro without `localFetch`), and a host's Cache-Control is never replaced. core: `createWorker` passes the invocation's `ctx` to `infra(env, ctx)` (and `scheduled` accepts it), `WorkerContext` gains the optional `cache`, and an answer without its own `Cache-Control` is sent `private, no-store`, so Workers Cache never stores a session's reads.

### Patch Changes

- 5abf4a7: The admin's first screen downloads less JavaScript: in the fixture host its first route fetches 920 kB instead of 1110 kB (284 kB instead of 329 kB gzip; CSS unchanged at 203 kB). The data table, the media picker and the typed API client now load with the screens that use them, and the rich text editor loads only when a cms form shows a rich text field. A cms field editor (rich text or a registered widget) that fails to download shows an error with a Reload page action instead of an empty field. `@opulonjs/admin`, `@opulonjs/media` and `@opulonjs/cms` declare `"sideEffects": false`.

  The editor's tiptap and ProseMirror code still forms one chunk over Vite's 500 kB warning unless the host splits it. To opt in, add the new `editorChunkGroup` (from `@opulonjs/admin/vite` or `@opulonjs/ui/vite`) to the admin's Vite config: `build: { rolldownOptions: { output: { codeSplitting: { groups: [editorChunkGroup] } } } }`. The presets themselves add no chunking options.

- 9775d9c: `useApiClient` called in a component's `setup` drops answers that arrive after that component unmounted: the returned promise never settles, so code after the `await` cannot change a screen, toast or route that moved on. The request itself still completes. Pass `useApiClient(group, { detached: true })` for a call handed to an owner that outlives the component, such as the `save` given to `useAdmin().saveLocale`; the users Account and User screens do.
- 2130809: `cmsNitroHooks` gains `renderRoute` for Nuxt's `render:route` hook: on Workers no page is streamed (`experimental.ssrStreaming`), cms reads or not, because which pages read the cms is known only once they render; this keeps every page's Cache-Tags on its headers. A streamed page that slips through answers `private, no-store` and loses any `Cache-Tag`, in any header case and on headers H3 already holds. A host `Cache-Control` in any case is kept. `?preview` forwards the session only to the page's own origin. The hooks now typecheck against H3's event in a Nuxt app.
- 56c8af5: A media item uploaded through `MediaPicker` stays selected when the upload finishes while its cms editor saves, publishes or restores a revision: a disabled picker holds the upload and picks it once enabled, and the editors keep their lock until the response is on screen, through both requests of save-then-publish. The picker also ignores a lookup for a selection that changed meanwhile.

  A `MediaPicker` instance now belongs to one field. A host that reuses one instance for several fields (rebinding `v-model` to another field) must key it by the field, e.g. `<MediaPicker :key="field" v-model="values[field]" />`, so an upload held for one field is dropped with its instance instead of landing in the next one. The cms editors already unmount their fields when the document changes.

- 82541fe: Review fixes. users: a session is created atomically with deactivation and password reset (migration 0002), invitations are checked and written under the users/roles lock, one pending invitation per address (migration 0003), and accepting an invitation is rate limited per address and checks the token before hashing the password. cms: redirect paths are decoded and canonical (dot segments, repeated slashes) for writes, CSV import and lookup; backslashes and `//` are refused. emails: the retry cap holds when a last attempt was cut off; public emails use core's content locales (the `contentLocales` option is removed); bodies are sanitized with sanitize-html instead of xss. core: composition refuses the Authorization middleware or a Policy on a public group.
- b605844: Review fixes, round 2. cms: SSR drops credentials passed to the in-process cms fetch outside `?preview`, and HTML that read any non-public cms answer is `private, no-store` without Cache-Tag; `resolve` answers non-site paths (encoded `//`, backslashes, control characters) as not found and redirects to canonical paths in one hop, never off the site; in the default locale, redirect paths drop its own prefix and a `from` under another locale's prefix is refused, so a redirect cannot loop through resolve's prefix redirect; the sitemap index links children at `<apiPrefix>/cms/sitemaps/<file>`, and routed collections' sources are `cms.items.<key>`; Cache-Tag headers stay under 8 KiB by collapsing page and item tags into `cms:routes` (also for SSR HTML); a Cloudflare purge's deadline covers its body. users: accepting an invitation takes the users/roles lock first, so it cannot deadlock with a re-invite. emails: every delivery attempt ends at a deadline inside its lease, and Resend's timeout covers the response body.
- 44fc4b2: Review fixes, round 3. Redirect paths still under a locale prefix after the default locale's own prefix is dropped (`/en/en/x`, `/en/it/x`) are refused, in the admin and per row in CSV import, so they cannot loop through resolve. An answer whose Cache-Tag header stays over 8 KiB after collapsing (Read API or SSR HTML) is `private, no-store` without Cache-Tag. Page, item and redirect paths share one 1,024-character limit, refused on write and applied by `resolve` after the locale prefix.
- 90ae5aa: Split sitemap sources into children of at most 10 MB of uncompressed UTF-8 XML and 50,000 URLs to reduce buffered response memory in Workers.
- Updated dependencies [2cfa7cb]
- Updated dependencies [5695e71]
- Updated dependencies [5abf4a7]
- Updated dependencies [66b5358]
- Updated dependencies [75a1754]
- Updated dependencies [9b5e748]
- Updated dependencies [9775d9c]
- Updated dependencies [d469616]
- Updated dependencies [6636323]
- Updated dependencies [9acc196]
- Updated dependencies [7a40f65]
- Updated dependencies [e134aff]
- Updated dependencies [989b8f8]
- Updated dependencies [a6b8976]
- Updated dependencies [6a1cb67]
- Updated dependencies [56c8af5]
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
  - @opulonjs/media@0.1.0
