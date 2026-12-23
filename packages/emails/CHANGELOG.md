# @opulonjs/emails

## 0.12.0

### Patch Changes

- @opulonjs/admin@0.12.0
  - @opulonjs/core@0.12.0
  - @opulonjs/ui@0.12.0

## 0.11.0

### Minor Changes

- 5dfdd55: The admin's first load no longer includes the modules' HttpApi groups. In a host without a dashboard widget that calls an API, the first route is about 14 kB gzip smaller. Every `/api` export stays where it was. A host module gets the same effect when its `admin.ts` imports the permission and audit-action lists from a file of their own instead of `api.ts`.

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

- a378d29: A rich text link can open in a new tab: the link popover of `RichTextControl` has an "Open in new tab" switch (English, Slovak, Italian), and cms keeps `target="_blank"` on such a link when it saves, always with `rel="noopener noreferrer"`. Any other `target` and any `rel` sent with the HTML are dropped; a link without the option is stored as before. The editor no longer writes Tiptap's default `target` and `rel` on every link. `RichTextControl` takes `:new-tab-links="false"` to hide the switch; the email template editor does, since an email body keeps only `href`.
- Updated dependencies [f08497d]
- Updated dependencies [a378d29]
- Updated dependencies [ab3de1a]
  - @opulonjs/ui@0.10.0
  - @opulonjs/admin@0.10.0
  - @opulonjs/core@0.10.0

## 0.9.0

### Patch Changes

- @opulonjs/admin@0.9.0
  - @opulonjs/core@0.9.0
  - @opulonjs/ui@0.9.0

## 0.8.0

### Minor Changes

- 69b02e1: Emails can go out over SMTP as well as Resend: `smtpMailer()` from the new `@opulonjs/emails/smtp` entry is a `Mailer` layer over Nodemailer. The server is the `EMAILS_SMTP_URL` secret (`smtps://user:password@host:465` or `smtp://user:password@host:587`). TLS is required: a server that offers no STARTTLS is refused before sign-in. On Cloudflare Workers it needs the `nodejs_compat` flag. Hosts on Resend are unchanged and do not bundle Nodemailer.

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

- ee2530d: Send attachments, copies and a reply-to address per email. `EmailService.send` takes `cc`, `bcc`, `replyTo` (default: the module's configured `replyTo`) and `attachments`. An attachment is either `{ filename, contentType, content }`, whose bytes are stored with the queued email until it is sent or failed, or `{ filename, contentType, size, key }`, for which only that metadata is stored and the host's new `AttachmentResolver` service returns the bytes at every delivery attempt. A retry sends the same copies, reply-to and attachments; a resolver failure, or bytes of another length than `size`, fails that attempt like a provider error, and the email log and the server log record only the file name, never the resolver's error text or the key. Attachments of one email may add up to `maxAttachmentsBytes` (10 MiB), those sent with `content` to `maxStoredAttachmentsBytes` (4 MiB); a larger send fails with the typed `AttachmentsTooLarge` (HTTP 413, `scope` `stored` or `total`) and queues nothing. `OutgoingEmail` gains `cc`, `bcc` and `attachments`, so every `Mailer`, `captureMailer()` included, receives them; `Mailer.resend` sends them to Resend. The email log API and screen show cc, bcc, reply-to and each attachment's name and size, never its content. Migration `0003_add_email_log_copies_and_attachments` adds the `cc`, `bcc`, `reply_to` and `attachments` columns to `emails.email_log`.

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

- 989b8f8: Add `@opulonjs/emails`: modules declare email templates with `emailTemplate({ key, audience, placeholders, defaults })` in `contributes` (they must depend on `emails`), and send them with `EmailService.send(template, { to, locale, vars, about })`. A send writes a queued email log row in the caller's transaction and is delivered after commit; the `emails.outbox_sweep` task retries (3 attempts with backoff) and `emails.log_purge` removes rows after 90 days. Staff emails render in the recipient's admin locale, public ones in a content locale. The host configures `emails({ from, brand, layout?, adminLocales?, contentLocales? })` and provides a `Mailer` in its infra: `Mailer.resend()` (secret `EMAILS_RESEND_KEY`), `Mailer.log` or `captureMailer()` for tests. `emailsAdmin()` adds the email log screen (`emails.log.view`); pass the package's directory in `opulonAdmin({ sources })`. Core adds `defineExtensionPoint` and `contributes` on `defineModule`: composition rejects duplicate contribution keys, a missing owner, a contributor without `dependsOn` on the owner and keys outside the contributor's prefix.
- a6b8976: Email template overrides: `emailsAdmin()` adds an email templates screen (permission `emails.templates.manage`) listing every contributed template with its audience, placeholders and per-locale override state, and an editor to override subject and body per locale, insert placeholders and email components, preview with sample values, send a test to yourself through the outbox, reset to the default and turn a template off (its sends are logged as `skipped`). Overrides are sanitized to the restricted rich text format on save and at render; edits and test sends are audited (`emails.template.*`). Email components are written as `[[name prop="value"]]` in bodies (code defaults included) and rendered at send time: the package ships `button`, `callout`, `divider` and `table`, and hosts add their own with `emails({ components: [emailComponent({ name, props, render })] })`. `@opulonjs/admin` re-exports `useRoute` and `RouterLink` for module screens; `RichTextControl` exposes `insert(content)`.
- fe35a6d: First public release: the seven packages ship together as 0.1.0, proven by the fixture host on real Workers with Hyperdrive, R2 and the cron trigger.

### Patch Changes

- 82541fe: Review fixes. users: a session is created atomically with deactivation and password reset (migration 0002), invitations are checked and written under the users/roles lock, one pending invitation per address (migration 0003), and accepting an invitation is rate limited per address and checks the token before hashing the password. cms: redirect paths are decoded and canonical (dot segments, repeated slashes) for writes, CSV import and lookup; backslashes and `//` are refused. emails: the retry cap holds when a last attempt was cut off; public emails use core's content locales (the `contentLocales` option is removed); bodies are sanitized with sanitize-html instead of xss. core: composition refuses the Authorization middleware or a Policy on a public group.
- b605844: Review fixes, round 2. cms: SSR drops credentials passed to the in-process cms fetch outside `?preview`, and HTML that read any non-public cms answer is `private, no-store` without Cache-Tag; `resolve` answers non-site paths (encoded `//`, backslashes, control characters) as not found and redirects to canonical paths in one hop, never off the site; in the default locale, redirect paths drop its own prefix and a `from` under another locale's prefix is refused, so a redirect cannot loop through resolve's prefix redirect; the sitemap index links children at `<apiPrefix>/cms/sitemaps/<file>`, and routed collections' sources are `cms.items.<key>`; Cache-Tag headers stay under 8 KiB by collapsing page and item tags into `cms:routes` (also for SSR HTML); a Cloudflare purge's deadline covers its body. users: accepting an invitation takes the users/roles lock first, so it cannot deadlock with a re-invite. emails: every delivery attempt ends at a deadline inside its lease, and Resend's timeout covers the response body.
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
