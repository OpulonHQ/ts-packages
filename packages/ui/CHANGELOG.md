# @opulonjs/ui

## 0.12.0

No changes in this release.

## 0.11.0

### Minor Changes

- 0da6930: Editors can copy the address of a heading and paste it as a link in another page or item. In the link dialog of a rich text field, each heading under "Headings in this text" has a copy button. It copies the public path of the page or item in the content language being edited, followed by `#<id>`: the published path while the document is published in that language, else the path in the form. A heading saved without an `id` gets one, and the field counts as changed. When the browser refuses clipboard access, the address goes to the dialog's address field to be copied by hand.

  `RichTextControl` and `Field/RichText` take an optional `path`, the public path of the document that holds the text. Without it the button copies `#<id>` alone.

- 129c7fd: `DataTable` no longer logs a cancelled load as a console error: one still running when the page is left or reloaded, when the table unmounts, or when a newer load replaces it. A load that was running when the user chose Stay at a leave prompt, and then fails, shows "Try again" but is not logged. Any other failed load is still logged and shown with "Try again".
- f127989: Editors can link to another page or item, or to one of its headings, without typing an address. The link dialog of a cms rich text field has a search, "Find a page or item". It finds the pages and the items of routed collections that are available in the content language being edited, by title or path. Picking one fills in its public path and lists its `h2` and `h3`; picking a heading adds `#<id>`. The path and the headings are the published ones while the target is published in that language, else the draft's. Headings without a stored `id` are left out, and the dialog says so.

  - `GET /pages` and `GET /collections/:collection/items` of the Admin API take an optional `locale`: titles and paths are in it where the draft is available there. Without it the answers are unchanged. **Code that calls `listPages` on a client of `CmsGroup` now passes a query: `client.listPages({ query: {} })`.** `useContent().listPages()` works as before.
  - `RichTextControl` and `Field/RichText` have a `link-target` slot in the link dialog. Its `pick(href)` puts an address in the address field; Apply stores it.

- a65c0f5: Rich text can hold images from the media library. Turn the `image` format on per field with `fields.richText({ formats: ['image'] })`, or with `defineCms({ richTextFormats: ['image'] })` for the built-in `rich_text` section; a field without it is unchanged. The toolbar's Image button opens the media picker. The stored HTML is `<img data-media="<media id>">`, which an import can write through the Admin API; the sanitizer drops any other image. The Read API, the page previews and the item preview answer `<img>` with `src`, `srcset`, `width`, `height` and the media item's alt text, and the answer carries the item's cache tag. An image whose media item is gone is left out. The site styles the tag: add `max-width: 100%; height: auto`.

  `RichTextControl` and `Field/RichText` take an `image` toolbar tool, a `resolveImage` prop and an `image` slot. `MediaPicker` has a `trigger` slot that replaces its preview and buttons. Its `picked-close` event fires when the dialog closes after a pick, so the caller can choose where the focus goes.

## 0.10.0

### Minor Changes

- f08497d: A rich text heading keeps a stable `id`, and the editor's link dialog offers the headings of the text as link targets. The cms sanitizer now keeps `id` on `h2` and `h3` when it is 1 to 64 letters, digits, `-` or `_` and not already used in the field value; any other `id` is dropped. A link `href="#<id>"` is stored as before. In the cms admin the editor gives a new heading an id such as `h-3fa9c2d1`, keeps it when the heading is reworded, and gives older headings one when their field is next edited. `CmsRichText` outputs the stored ids, so the link scrolls with no host code. Stored content is not migrated and renders unchanged until then. `RichTextControl` and `FieldRichText` take a new `headingIds` prop, off by default, for hosts whose own sanitizer keeps `id` on headings; the kit text has a new `linkHeadings` string.
- a378d29: A rich text link can open in a new tab: the link popover of `RichTextControl` has an "Open in new tab" switch (English, Slovak, Italian), and cms keeps `target="_blank"` on such a link when it saves, always with `rel="noopener noreferrer"`. Any other `target` and any `rel` sent with the HTML are dropped; a link without the option is stored as before. The editor no longer writes Tiptap's default `target` and `rel` on every link. `RichTextControl` takes `:new-tab-links="false"` to hide the switch; the email template editor does, since an email body keeps only `href`.

### Patch Changes

- ab3de1a: A rich text that ends in a heading, a list or a quote no longer shows unsaved changes as soon as the cursor is placed in it. The editor used to append an empty paragraph to such a text on the first click, which changed the value before anything was typed. Press Enter at the end of the last block to continue with a paragraph.

## 0.9.0

No changes in this release.

## 0.8.0

### Patch Changes

- 0abc228: The rich text editor's toolbar stays in view while a long text scrolls, and wraps instead of running off a narrow column. On the cms page editor, the inputs column next to the preview can be dragged wider; the width is remembered in the browser.

## 0.7.0

### Minor Changes

- 96669fc: A rich text format can carry named colours. `fields.richText({ formats })` and `defineCms({ richTextFormats })` take `{ format: 'textColor' | 'highlight', colors }` next to the bare `'highlight'`, where a colour is `{ name, label, preview }` (`RichTextColor`). The field's editor gets one button per colour format after Strikethrough. It opens a list of the colours by label, with a swatch and a Remove colour action. Save stores `<span data-color="name">` for text colour and `<mark data-color="name">` for highlight, with no `style`, `class` or colour value. A name the field does not allow drops the tag and keeps its text. A bare `<mark>` stays valid in a field that names highlight colours. `preview` is a CSS colour used only in the admin. The packages ship no CSS for `mark` or `span[data-color]`: the public site maps the names to its tokens. Definitions throw at load for a name outside `[a-z][a-z0-9-]*`, a name repeated in one list, and a format named twice in one field. `formats: ['highlight']` and `sanitizeRichText` behave as before. `RichTextFormat` is now a union, so host code that reads `field.formats` as strings must handle the object entries. In `@opulonjs/ui`, the `toolbar` prop of `RichTextControl` and `Field/RichText` takes `RichTextTool`: a `RichTextButton` or a `RichTextColorTool` (`{ format, colors }` with string labels). `@opulonjs/ui` now depends on `@tiptap/core` for the two colour marks.
- ca656c1: A host can turn on extra rich text formats per field. One ships: `highlight`, a bare `<mark>`. `fields.richText({ formats: ['highlight'] })` adds a Highlight button after Strikethrough in that field's editor and makes Save keep `<mark>`, without any attribute. `defineCms({ richTextFormats: ['highlight'] })` does the same for the built-in `rich_text` section. A field without the option keeps today's toolbar and sanitizer output, so `<mark>` is dropped there and its text kept. `sanitizeRichText` from `@opulonjs/cms/server` is unchanged: it keeps no extra format. In `@opulonjs/ui`, `RichTextButton` gains `'highlight'`, which is not in `defaultRichTextToolbar`; `RichTextControl` loads the highlight mark only when its toolbar has the button. `@opulonjs/ui` now depends on `@tiptap/extension-highlight`. The packages ship no CSS for `mark`: the public site styles it.

## 0.6.0

No changes in this release.

## 0.5.1

No changes in this release.

## 0.5.0

### Minor Changes

- 6c70812: A host chooses the admin languages: `createAdmin({ locales: ['en', 'it'], defaultLocale: 'it' })`. The language menu, the language picker on the account and user screens, Nuxt UI's own texts and the kit's texts follow that list; a user whose saved language is not offered gets the default. With one language offered the language menu is hidden. Without `locales` the admin offers English and Slovak as before. `createAdmin` throws when `defaultLocale` is not one of the offered languages. Before sign-in the page is marked with the language it shows (`<html lang>`): the default language on a fresh start, the language the user had after a sign-out. It shows English for a text the auth module's catalog lacks.

  The packages ship Italian catalogs next to English and Slovak for the shell, the kit and the users, cms, emails and media modules. `@opulonjs/ui` exports `nuxtUiIt`; `useAdmin().locales` holds the offered list.

  An admin module needs only an English catalog: `defineAdminModule({ messages: { en } })`. Other languages are optional and may be partial, and a text a language lacks is shown in English. `defineAdminModule` returns the loaders it was given as present (`module.messages.sk()` still compiles for a module that has `sk`), and accepts a named interface of loaders. The type check that a second catalog labels every permission and audit action is gone; only the English catalog must label them.

- 46d314a: A host can put a Cloudflare Turnstile check in front of staff sign-in and password-reset requests, and use the same check on its own forms. With `USERS_TURNSTILE=true` in the Worker env, `POST /api/users/auth/sign-in` and `/api/users/auth/request-password-reset` answer 403 `TurnstileFailed` unless the payload's new `turnstileToken` passes, before any user lookup, password check or rate-limit count. The check needs `USERS_TURNSTILE_SECRET` and `USERS_TURNSTILE_HOSTNAMES` (comma-separated). A siteverify that fails, answers a non-2xx status or does not answer within 5 seconds refuses the request. `usersAdmin({ turnstile: { siteKey } })` shows the widget on the sign-in and forgotten-password screens; when Cloudflare's script does not load they say so and offer a retry. The two sides must agree: the check on without a secret or hostnames, or a request that carries a token while the check is off, answers 403 `TurnstileNotConfigured`, and the screens say the check is not set up. With `USERS_TURNSTILE` unset and no site key, sign-in behaves as before. `Users.requestPasswordReset(headers, email)` takes the token as an optional third argument.

  `verifyTurnstile({ secret, hostnames, action, token })` from the new `@opulonjs/core/turnstile` entry is the server check as a Promise, for a host route: it asks siteverify and compares the action and the hostname. `@opulonjs/ui/components/Turnstile` is the widget for a host form (`v-model` is the token, `site-key` and `action` are props, `reset()` asks for a new token, the `unavailable` slot shows when the script does not load). Cloudflare's dummy keys work for local development: its dummy secrets answer hostname `example.com` and no action, so with one of them those two comparisons are skipped. See the users README.

  Config now reads boolean and number values of the Worker env (a Wrangler `vars` entry such as `USERS_TURNSTILE = true`) as their text; before, only strings were read and such a value fell back to its default without a word. A host that wrote a var in a form its Config key does not accept now fails instead: `USERS_PASSWORD_CONFIRM_WINDOW = 300` as a number was ignored and is now a Config error on sign-in, password reset and every request that reads the session; invitation inspection still answers. Write it as a duration, `"5 minutes"`.

- f69140b: Add five form fields to the UI kit, each with the `Field/*` props (label, error, disabled) and replaceable through `overrides.components`:

  - `Field/Date`: a `YYYY-MM-DD` day in the native date input.
  - `Field/DateTime`: an ISO 8601 UTC instant, edited in the native date and time input in the browser's time zone.
  - `Field/Money`: the user types a decimal amount (`12.50` or `12,50`), the model is the integer number of minor units of `currency` (1250 for EUR, 12 for JPY). The number of decimals comes from `Intl`; no floating-point math. The input takes only text that is such an amount: an edit or a paste that is not one changes nothing, so the text shown always is the model.
  - `Field/File`: one `File` from the native file input, printed from the model with a Remove button; the native input always holds the model's file, or none. A file over `maxSize` (bytes) or outside `accept` is refused with a message until the choice changes. Sending the file is the screen's job.
  - `Field/Relation`: the screen passes `search(term)`, which answers the options (usually from the server); the field calls it when the list opens and 250 ms after the last keystroke, drops an answer that a newer search or a newer keystroke superseded, and offers options only once the current request has answered. An optional value has a Clear button, disabled with the field and the form. `item` gives the label of a value that is already set.

  `DataTable` gains `dateFilters` (a From and a To day per filter; `load` gets them as the new optional `query.dateRanges`, client mode filters by the row value's local day) and `reorderable` (a drag handle plus Move up and Move down buttons per row, a screen-reader announcement of the new position, and a `reorder` event with the rows in their new order: all of `rows` in client mode, the current page's rows in server mode). Reorder is off while a search, a filter or a sort is active, and in server mode until the answer of the current query shows. A move names its rows by object identity: a row that no longer shows moves nothing. Saving the order is the screen's job. New type exports: `DataTableDateFilter`, `DateRange`.

  `useUnsavedChanges` and `sameContent` in `@opulonjs/admin` now see a picked or replaced `File` as a change.

## 0.4.0

No changes in this release.

## 0.3.0

No changes in this release.

## 0.2.0

### Minor Changes

- 5d53e23: Lists keep every column in view and answer the same way on every screen. `DataTable` cells wrap (long words and paths anywhere) instead of Nuxt UI's one line, so a long title or path no longer pushes the columns after it out of the visible box (a collection with long post titles hid Status and Updated on a 1440 px screen); a column with `nowrap: true` stays on one line (statuses, dates, numbers). The first load shows "Loading…" instead of the empty state; a failed load shows its message with a "Try again" button and no empty state (`errorMessage` sets the message; the `error` slot still replaces both); an empty result while a search or filter is active says "Nothing matches the search or filters." with Reset; clickable rows get the pointer cursor.

  `formatDate` and `formatDateTime` (medium date, short time, the admin locale) format every list and history date: pages, items, revisions, media and the email log. The cms column reads "Updated" as media's does. Pages sort by any column like a collection's items; the users list sorts by status; email templates open on a row click like every other list and name their languages; the email log and template columns follow a language switch.

- 8002758: One language switch per editor instead of a tab strip on every field. While the host has more than one content locale, the page, item, site settings and menu editors show `LocaleSwitch` ("Content language", the language names from `languageName`) above the form, and every localized field, the path, availability and SEO of a page or routed item, and every menu entry's label show the chosen language; the other languages' controls stay mounted and hidden, so nothing typed in them is lost and focus can reach them. The language last chosen holds for every cms editor of the admin until the page reloads, which starts on the first content locale again. Each label shows once (the legend that repeated it is gone). With several content locales a field every language shares says "All languages" next to its label, and a localized control's description names its language for screen readers only (the switch shows it); with one locale there is no switch and neither. The page editor's switch and its preview language are one value: changing either changes both, and a click in the preview turns the editor to the preview's language before focusing the field. A save or publish the server refuses for a value of one language turns the editor to that language, read from the message (`at ["title"]["it"]`, "The it path …", "… is required in en.", "… needs a label in en."). The revision shown under an editor follows its language and has its own switch over the content locales and any other locale its snapshot holds; a language the snapshot lacks shows empty, and one only the snapshot holds is chosen in the revision alone, leaving the editor's language as it was. Stored data, the API and form field names are unchanged.

  Host field widgets now receive `hint`: "All languages" on a field every language shares while there are several content locales, unset otherwise. Declare it (`hint?: string` in `defineProps`) and show it next to the label, as `CmsWidgetProps` documents; a widget that does not declare it, and keeps `inheritAttrs`, gets it as a `hint` attribute on its root element. A localized widget gets no language: the built-in ones read it out through `srHint`.

  `LocaleSwitch` is native radios in a radiogroup named "Content language" (or `label`), underlined like `LocaleTabs`, and renders nothing for fewer than two locales. `FieldProps` takes `srHint`: in the control's description (`aria-describedby`) but not shown, ignored next to `hint`. `FieldToggle` describes its switch by its description, `hint` (now shown at the end of the switch's row, where it was dropped before), `srHint` and help, all outside the switch's label; a form error replaces that description while it shows. `MediaPicker` takes `hint` and `srHint` and is a group named by its label and described by them.

  The rich text editor's editable area takes its accessible name from the field's label and its description (hint, help, error) from the form field, as Nuxt UI's own inputs do: `RichTextControl` takes a `label`.

- 516ae41: The sidebar lists what you can open and keeps your place. A `NavItem` takes `children` (`NavChild`: a message key or a name per admin locale, and route params): the item becomes an expandable group whose entries open its route with their params, drawn as a tree (a line down the side, a rounded branch and a dot into each entry, darker on the current one), and a group opens itself when you are in it and otherwise stays as you left it. cms lists every collection under Collections and every menu under Menus, so their screens lose the row of tab buttons and take the collection's or menu's name as their title. A route's `nav` names the nav entry a screen without one belongs to (`cms.page` → Pages, `cms.item` → Collections, `users.user` → Users, `emails.template` → Email templates), and `useNavTarget()` names the exact entry when the route cannot (an item editor names its collection); the entry stays highlighted and the navbar shows its name on detail screens, where it was empty. Content reads Pages, Collections, Menus, Media, Redirects, Site settings in every host (`order` 10 to 60); a host's own Content item with the default `order` 0 now sorts above Pages, so give it an `order` above 60 to keep it after them. Nav items without a `group` now show next to Dashboard as documented; they were dropped whenever another group existed. The user screen gets a breadcrumb back to Users.

  `Brand` takes `wordmark` (a wide logo that includes the name, shown instead of mark and name in the open sidebar) and `wordmarkDark`, and `logoDark` for the square mark.

- d3f7e8a: Unsaved changes are never missed. `useUnsavedChanges({ current, saved, save, discard, busy?, saveLabel?, bar? })` registers an editor with the shell: while what is on screen differs from what was saved (`sameContent`: empty values a form writes on its own, `null`, `''`, `false`, `[]` and `{}`, do not count), the shell shows `UnsavedChangesBar` under the screen (always in view) with "Unsaved changes", Discard (asks first, then puts the saved values back without a request) and the editor's Save; Cmd/Ctrl+S saves (not behind an open dialog); a polite live region announces the bar; leaving for another path, signing out or reloading asks "Discard unsaved changes?" once (not for a redirect a guard starts, not after the session ended, not while the editor's own save is in flight, which carries its changes); the new-version Reload asks too. `useLeaveGuard(dirty)` adds state that saves on its own (a widget) to the guard without the bar; `confirmDiscard()` asks before an in-screen switch replaces edits.

  The page, item, site settings and menu editors use it: "Save draft" moves from the header to the bar, and the header keeps the status, Publish (saves what is on screen first), Unpublish and Delete. The page editor uses `PublishActions` like the others. Unpublish asks first ("Take it off the website?") and no longer replaces edits on screen with the saved draft. The cache-purge notice sits under the header on every editor.

## 0.1.0

### Minor Changes

- 6636323: Add a permission-protected audit API, a filterable admin audit log, and reusable subject timelines on user detail screens.

  IP addresses and user agents are masked when events are past the configured IP retention window, even before the retention task runs. Audit paging is capped at offset 10,000; the admin shows the accessible history window and suggests refining filters.

  Breaking for hosts using module IDs `me` or `audit`: composition now rejects these IDs because core owns their root API routes. Rename those host modules before upgrading.

  DataTable adds the optional `maxPage` prop and `error` and `pagination-limit` slots for bounded paging and custom failure and limit messages.

- a6b8976: Email template overrides: `emailsAdmin()` adds an email templates screen (permission `emails.templates.manage`) listing every contributed template with its audience, placeholders and per-locale override state, and an editor to override subject and body per locale, insert placeholders and email components, preview with sample values, send a test to yourself through the outbox, reset to the default and turn a template off (its sends are logged as `skipped`). Overrides are sanitized to the restricted rich text format on save and at render; edits and test sends are audited (`emails.template.*`). Email components are written as `[[name prop="value"]]` in bodies (code defaults included) and rendered at send time: the package ships `button`, `callout`, `divider` and `table`, and hosts add their own with `emails({ components: [emailComponent({ name, props, render })] })`. `@opulonjs/admin` re-exports `useRoute` and `RouterLink` for module screens; `RichTextControl` exposes `insert(content)`.
- b19c299: Edit pages in three panes: the page settings and the ordered section list on the left (select, add, move, remove), a live preview of the unsaved draft in the middle, and the inputs of the selected section or the page settings on the right. The layout follows the editor's own width: three panes when they fit, the preview beside the outline and inputs on medium widths (a 1024 px screen with the sidebar), one stacked column on narrow screens. Pass `cmsAdmin({ preview: { url } })` to show the host site's page in the preview frame; without it the editor has two panes. Clicking a section in the preview selects it and focuses its input (the input of the field a `data-cms-field` element names) in the language the preview shows. `@opulonjs/cms/site` exports `useCmsLivePreview(initial, { adminOrigin })`, which renders the draft the admin posts for the same page and reports clicks; it accepts messages only from `adminOrigin`, only inside a frame on a `?preview` page, and does nothing without an origin; section markers and click handling start once the admin posts a draft of the page shown; when the URL loses `?preview` or a reactive `adminOrigin` goes away, it drops the draft and stops. In live mode `CmsSections` marks each section root with `data-cms-section`. The admin builds the preview with the same code as `GET /pages/:id/preview` from the draft cleaned as Save cleans it (rich text sanitized, URL links and SEO text trimmed, empty values dropped, URL links Save would refuse left out); nothing is saved until Save or Publish.

  `LocaleTabs` takes an optional `v-model` with the locale whose tab is shown.

- 4847ec7: Add the UI kit and the admin shell. `@opulonjs/ui` wraps Nuxt UI 4: kit components at `@opulonjs/ui/components/<Name>` (DataTable, LocaleTabs, ConfirmDialog, StatusBadge, PageHeader, EmptyState, StatCard, RichTextControl, `Field/Text`, `Field/Textarea`, `Field/Number`, `Field/Select`, `Field/Toggle`, `Field/RichText`), built one file per component, en/sk kit strings, re-exports of the Nuxt UI components admin screens use, and the `opulonUi()` Vite preset in `@opulonjs/ui/vite` (build-time brand: palettes, radius, font, component overrides; self-hosted Inter; offline Lucide bundle, no Iconify API calls). `createAdmin` now renders a Nuxt UI dashboard: nav groups (Content, Users, Settings, host groups by order), dashboard widgets, nav, routes and widgets filtered by `/me` permissions, sign-in routing through exactly one auth provider, en + sk messages extensible by the host, and the user's admin locale. `defineAdminModule` takes the module's `permissions` and `auditActions` catalogs and then requires en and sk labels (`permissions.<key>`, `audit.<key>`) for every key at type level. `useAdmin()` exposes the signed-in user and `can(permission)` to module screens. `opulonAdmin({ brand })` applies the brand at build time.
- fe35a6d: First public release: the seven packages ship together as 0.1.0, proven by the fixture host on real Workers with Hyperdrive, R2 and the cron trigger.

### Patch Changes

- 5695e71: The admin Vite dev server starts from installed packages with the stock `opulonAdmin()` preset: the host's `@opulonjs/*` packages (from any dependency field) and `effect` are no longer prebundled (before, only with component overrides), so the kit no longer imports Nuxt UI from the host root.
- 5abf4a7: The admin's first screen downloads less JavaScript: in the fixture host its first route fetches 920 kB instead of 1110 kB (284 kB instead of 329 kB gzip; CSS unchanged at 203 kB). The data table, the media picker and the typed API client now load with the screens that use them, and the rich text editor loads only when a cms form shows a rich text field. A cms field editor (rich text or a registered widget) that fails to download shows an error with a Reload page action instead of an empty field. `@opulonjs/admin`, `@opulonjs/media` and `@opulonjs/cms` declare `"sideEffects": false`.

  The editor's tiptap and ProseMirror code still forms one chunk over Vite's 500 kB warning unless the host splits it. To opt in, add the new `editorChunkGroup` (from `@opulonjs/admin/vite` or `@opulonjs/ui/vite`) to the admin's Vite config: `build: { rolldownOptions: { output: { codeSplitting: { groups: [editorChunkGroup] } } } }`. The presets themselves add no chunking options.

- 9b5e748: The sidebar's user block opens a user menu: the user's name and email, account settings, a language submenu and sign-out. The auth provider supplies the account route (`accountRoute`) and saves the language (`setLocale`); the users module no longer lists My account in the nav. Everything clickable shows the pointer cursor, table rows with a row action included.
  Language names start with a capital (`Slovenčina`, `Angličtina`) in the user menu, the account language picker and `LocaleTabs`, through the new `languageName` helper.
- e134aff: Fixes from the redeploy smoke. A revalidated admin file (304) is no longer answered with `index.html`, which broke the logo after the first load. A request that ends in a 5xx logs its cause; Better Auth server errors carry their response body. A rate-limited sign-in reports a `retryAfter` within the window: Better Auth's pool now reads `bigint` as a number. The default admin theme follows Kumiba: neutral grays, a black primary in light mode and a white one in dark mode, unless the brand sets its own.
- 5f8d9d9: Two editors on the same page, item, site settings or menu no longer overwrite each other's draft. Every document now carries a `version` that every draft write (save, publish, revision restore) advances. Saving, publishing or restoring a revision names the version the editor loaded; when the draft changed meanwhile, the request answers 409 `CmsConflict` with reason `draft_changed` and changes nothing. The admin keeps the editor's unsaved input on screen, says the draft changed, and offers to reload it. While a save, publish or restore is in flight the editor form is locked (fields, rich text and reference pickers), so nothing typed can be replaced by the response. Once the request ends, focus returns to the control that had it, or to the form itself when that control is gone or hidden. `RichTextControl` now follows its `disabled` prop after mount and announces it as `aria-disabled`.

  Breaking changes for API consumers:

  - `PUT /cms/pages/{id}/draft`, `POST /cms/pages/{id}/publish`, `PUT /cms/items/{id}/draft`, `POST /cms/items/{id}/publish`, `PUT /cms/settings/draft`, `POST /cms/settings/publish`, `PUT /cms/menus/{key}/draft`, `POST /cms/menus/{key}/publish` and the four `POST .../revisions/{revisionId}/restore` endpoints (under the host's API prefix, `/api` by default) require a `version` query parameter: the `version` of the document as last read. Without it they answer 400. Read the document first, or use the document the previous save, publish or restore returned.
  - `Page`, `PageSummary`, `Item`, `ItemSummary`, `SiteSettings`, `Menu` and `MenuSummary` have a new `version` field.
  - The server services `Pages.saveDraft(id, version, draft)`, `Pages.publish(id, version)`, `Items.saveDraft(id, version, draft)`, `Items.publish(id, version)`, `Settings.saveDraft(version, draft)`, `Settings.publish(version)`, `Menus.saveDraft(key, version, draft)`, `Menus.publish(key, version)` and every `restoreRevision(..., revisionId, version)` (`@opulonjs/cms/server`) take the loaded version. `Settings` and `Menus` saves, publishes and restores can now fail with `CmsConflict`.
  - Migration `0005_document_version` adds `cms.document.version`; run `opulon migrate` before deploying.
