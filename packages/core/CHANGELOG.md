# @opulonjs/core

## 0.12.0

No changes in this release.

## 0.11.0

### Minor Changes

- 5dfdd55: The admin's first load no longer includes the modules' HttpApi groups. In a host without a dashboard widget that calls an API, the first route is about 14 kB gzip smaller. Every `/api` export stays where it was. A host module gets the same effect when its `admin.ts` imports the permission and audit-action lists from a file of their own instead of `api.ts`.

## 0.10.0

No changes in this release.

## 0.9.0

No changes in this release.

## 0.8.0

No changes in this release.

## 0.7.0

### Patch Changes

- b0885d6: A page rendered through `cmsNitroPlugin` makes all its cms reads over one Worker runtime, so one database pool, instead of building a runtime and opening a new database connection for every read. The plugin marks the reads of one answered request with `ctx.sharedUntil`, a new optional field of `WorkerContext`: `createWorker`'s `fetch` serves every call carrying the same promise from one runtime and disposes it, after draining Background work, once the promise settles. A call without `sharedUntil` builds and disposes its own runtime as before, as do reads through `cmsNitroHooks` installed without the plugin.

## 0.6.0

No changes in this release.

## 0.5.1

No changes in this release.

## 0.5.0

### Minor Changes

- 0ad9cc4: Add a fixed-window rate limiter on Postgres. `RateLimit.hit(key, limit, window)` counts one hit in a single atomic statement and answers `{ allowed: true }` or `{ allowed: false, retryAfter }` (whole seconds until the key's window ends). `hitRateLimit(hyperdrive, key, limit, window)` from `@opulonjs/core/workers` is the same hit as a Promise, for a host route outside the composed API. Migration `0003_create_rate_limit` adds `core.rate_limit`, which stores a SHA-256 of each key, and the new `core.rate_limit_sweep` task deletes ended windows every 5 minutes.
- 49cbf90: An endpoint can require a recent password confirmation. Annotate it with `Sensitive` from `@opulonjs/core/api` (`.annotate(Sensitive, true)`, next to its `Policy`): a session that has not confirmed its password within the window gets 403 `PasswordConfirmationRequired`, after the session and permission checks. `POST /api/users/password-confirmation` with the user's password confirms the session that sent it; it allows 5 attempts a minute per client address, keyed as sign-in keys them (an IPv6 address counts as its /64; invitation acceptance now uses the same key), and writes the audit event `users.password_confirmation_failed` for a wrong password. The window is 5 minutes, or the duration in `USERS_PASSWORD_CONFIRM_WINDOW`. Requests made through `useApiClient` need no code: the admin shell answers the refusal with one password dialog and sends the request once more, and repeats nothing when the user cancels or the route changes. The dialog covers requests under the API prefix only; a host screen calling a route outside it handles the 403 itself. Host routes outside the composed API check the same with `staff.require(request, env, permission, { sensitive: true })`. Migration `0005_session_password_confirmed_at` adds a column to `users.session`. An auth provider gets the dialog by implementing `AuthProvider.confirmPassword`; `usersAdmin()` does. Core's `authorization(authenticate)` accepts `{ user, passwordConfirmed }`; a lookup that returns only a user never passes a `Sensitive` endpoint.
- 15ed652: Host routes outside the composed API can check the staff session. `staffAccess(server, { database })` from `@opulonjs/users/server` returns `session(request, env)`, which resolves with the signed-in staff user and their permissions or `undefined`, and `require(request, env, permission)`, which resolves with the user or with the 401 or 403 response the composed API answers. Both take a plain `Request`, return Promises and read the session and roles from Postgres on every call. `composeServer` takes a `permissions` option with the host's own permission keys; they join the catalog, so the Roles screen offers them. `@opulonjs/core` also exports `holdsPolicy`, and `@opulonjs/core/workers` exports `envConfig`. See the `@opulonjs/users` README for a Nuxt example.
- 46d314a: A host can put a Cloudflare Turnstile check in front of staff sign-in and password-reset requests, and use the same check on its own forms. With `USERS_TURNSTILE=true` in the Worker env, `POST /api/users/auth/sign-in` and `/api/users/auth/request-password-reset` answer 403 `TurnstileFailed` unless the payload's new `turnstileToken` passes, before any user lookup, password check or rate-limit count. The check needs `USERS_TURNSTILE_SECRET` and `USERS_TURNSTILE_HOSTNAMES` (comma-separated). A siteverify that fails, answers a non-2xx status or does not answer within 5 seconds refuses the request. `usersAdmin({ turnstile: { siteKey } })` shows the widget on the sign-in and forgotten-password screens; when Cloudflare's script does not load they say so and offer a retry. The two sides must agree: the check on without a secret or hostnames, or a request that carries a token while the check is off, answers 403 `TurnstileNotConfigured`, and the screens say the check is not set up. With `USERS_TURNSTILE` unset and no site key, sign-in behaves as before. `Users.requestPasswordReset(headers, email)` takes the token as an optional third argument.

  `verifyTurnstile({ secret, hostnames, action, token })` from the new `@opulonjs/core/turnstile` entry is the server check as a Promise, for a host route: it asks siteverify and compares the action and the hostname. `@opulonjs/ui/components/Turnstile` is the widget for a host form (`v-model` is the token, `site-key` and `action` are props, `reset()` asks for a new token, the `unavailable` slot shows when the script does not load). Cloudflare's dummy keys work for local development: its dummy secrets answer hostname `example.com` and no action, so with one of them those two comparisons are skipped. See the users README.

  Config now reads boolean and number values of the Worker env (a Wrangler `vars` entry such as `USERS_TURNSTILE = true`) as their text; before, only strings were read and such a value fell back to its default without a word. A host that wrote a var in a form its Config key does not accept now fails instead: `USERS_PASSWORD_CONFIRM_WINDOW = 300` as a number was ignored and is now a Config error on sign-in, password reset and every request that reads the session; invitation inspection still answers. Write it as a duration, `"5 minutes"`.

## 0.4.0

No changes in this release.

## 0.3.0

No changes in this release.

## 0.2.0

No changes in this release.

## 0.1.0

### Minor Changes

- 75a1754: Add the admin skeleton: `defineAdminModule`, `createAdmin` (hides modules missing from `/me`, reload notice on a new build), `useApiClient` for a module's own HttpApi group, and the `opulonAdmin()` Vite preset in `@opulonjs/admin/vite` (build id and API prefix injection). Core adds a minimal `/me` (build id, enabled module ids; `createWorker` now takes `buildId`), `serveAdmin` in `@opulonjs/core/workers` for the `/admin` SPA fallback and immutable assets, and the client-safe `@opulonjs/core/api` entry for module `/api` files.
- 6636323: Add a permission-protected audit API, a filterable admin audit log, and reusable subject timelines on user detail screens.

  IP addresses and user agents are masked when events are past the configured IP retention window, even before the retention task runs. Audit paging is capped at offset 10,000; the admin shows the accessible history window and suggests refining filters.

  Breaking for hosts using module IDs `me` or `audit`: composition now rejects these IDs because core owns their root API routes. Rename those host modules before upgrading.

  DataTable adds the optional `maxPage` prop and `error` and `pagination-limit` slots for bounded paging and custom failure and limit messages.

- 7a40f65: Add the rest of core: the `core()` module (hosts list it), `Audit.record` and `diffFields` writing `core.audit_event` in the caller's transaction, the daily `core.audit_purge` retention task (365 days, IP/UA nulled after 90, configurable via `core({ audit })`), `requirePermission` with an anonymous-by-default `CurrentActor` (the Authorization middleware sets the signed-in user, tasks run as the system actor), Effect `Config` read from the Worker env's string values only, and a staff-only `/me` (`private, no-store`) returning the user, admin locale, permission keys, enabled module ids, the permission catalog and the build id. `CurrentUser` now carries `name`, `email` and `locale`; `systemActor` is now a function taking the actor name. The admin's `Me` type follows the richer `/me`.
- 989b8f8: Add `@opulonjs/emails`: modules declare email templates with `emailTemplate({ key, audience, placeholders, defaults })` in `contributes` (they must depend on `emails`), and send them with `EmailService.send(template, { to, locale, vars, about })`. A send writes a queued email log row in the caller's transaction and is delivered after commit; the `emails.outbox_sweep` task retries (3 attempts with backoff) and `emails.log_purge` removes rows after 90 days. Staff emails render in the recipient's admin locale, public ones in a content locale. The host configures `emails({ from, brand, layout?, adminLocales?, contentLocales? })` and provides a `Mailer` in its infra: `Mailer.resend()` (secret `EMAILS_RESEND_KEY`), `Mailer.log` or `captureMailer()` for tests. `emailsAdmin()` adds the email log screen (`emails.log.view`); pass the package's directory in `opulonAdmin({ sources })`. Core adds `defineExtensionPoint` and `contributes` on `defineModule`: composition rejects duplicate contribution keys, a missing owner, a contributor without `dependsOn` on the owner and keys outside the contributor's prefix.
- 6a1cb67: Add the media library on R2. `media({ maxBytes, widths, imageUrl })` from `@opulonjs/media/server` serves `/api/media`: multipart upload through the Worker into `MediaStorage` (`R2MediaStorage(env.MEDIA_BUCKET)` from the host's infra), a magic-byte allowlist (JPEG, PNG, WebP, AVIF, GIF, PDF; no SVG or video) and a 20 MB default limit, rejected uploads answering `MediaRejected` with a readable message, image dimensions, alt text and captions per content locale, replace (same id, new version and URL, old URL keeps serving), archive and restore (no delete), permissions `media.view`, `media.upload`, `media.archive`, and Audit events for every write. `serveMedia(request, storage)` answers `/media/<id>/<version>/<filename>` with immutable caching; `ImageUrl` builds `/cdn-cgi/image` URLs and `MediaLibrary.resolve(ids, locale)` gives `{ url, alt, caption, width, height, mime, srcset }` for rendering. `@opulonjs/media/admin` adds `mediaAdmin()` (Content > Media) and `MediaPicker`. Core: hosts declare content locales once with `composeServer({ contentLocales })`; modules read them through `ContentLocales`, and `/me` (and the admin's `Me`) now include `contentLocales`.
- 358c403: Add the module contract and server skeleton: `defineModule`, `composeServer` (startup checks and the unprovided-services type check), `createWorker` and `PgFromHyperdrive` in `@opulonjs/core/workers`, and the `opulon migrate` CLI.
- 16f34ba: Page, sort and search users and collection items on the server. Reference fields use the shared searchable table, retain selected items across pages, and discard stale loads; saved references that were deleted or are not item IDs show as missing and stay removable. Item links pick a collection, then search its items, instead of listing every item in one select; removing the target clears the link. Users list responses now include a total and both list endpoints default to 25 rows with a 100-row maximum and bounded offsets. Both lists take `page`, `perPage`, `search`, `sort` and `direction`; the items list also takes `ids` (up to 100 comma-separated item IDs) and the users list `id` (one user).

  Breaking changes for API consumers:

  - `GET /cms/collections/{collection}/items` and `GET /users/users` (under the host's API prefix, `/api` by default) now return one page, 25 rows by default, instead of every row. Request further pages (`page`, `perPage` up to 100) to read them all.
  - The server services `Items.list(collection, query)` (`@opulonjs/cms/server`) and `UserManagement.users(query)` (`@opulonjs/users/server`) now take a required `query` and return one page with its `total`. Calls without a query, such as `Items.list('posts')`, no longer type-check and fail at runtime.

- fbd8cac: Purge cached Read API answers after media metadata edits, replacements, archive, and restore. Answers include media dependency tags, with a broad media fallback for oversized headers.

  Core now owns a durable cache purge outbox with three attempts, a bounded scheduled sweep, and a 20-second attempt deadline. CMS and media editors see pending and exhausted failures until cached answers expire. Move host imports of `workersCachePurge` to `@opulonjs/core/workers` and custom purge layers from CMS `CachePurge` to core `CachePurger`; adapters must fail on errors or refusals.

  Core exposes sanitized purge status at `GET /api/cache-purges` for permissions declared by producer modules through `cachePurgeStatusAccess`. The CMS status route is removed. Admin exports `CachePurgeNotice`, shared by CMS and media screens.

- 0832d55: Add `withTransaction` (nested calls use savepoints), `Background.afterCommit`, scheduled tasks (`tasks: [{ name, every: '5m' | '1h' | '1d', run }]` on `defineModule`, run as the system actor from one `*/5` cron through `createWorker().scheduled`) and `CurrentActor`/`systemActor`. `createWorker` disposes each invocation's runtime only after its background work settled.
- 5553449: Add `@opulonjs/users`: staff sign-in with email and password through Better Auth (login and sessions only, PBKDF2 hashes, its own `pg` pool over the SqlClient's URL, session cookie cache off, same-origin `httpOnly`/`SameSite=Lax` cookies, rate limits per client address in the database), invite-only onboarding (`POST /api/users/invitations`, `users.manage`; the invitee sets a password through the emailed link), password reset by email, deactivated users refused, and `users.*` audit events for sign-in, failed sign-in, sign-out, invitations and resets. `users()` implements core's Authorization middleware from the session (permissions from the user's roles; the built-in Super admin holds every composed permission) and reads Config `USERS_BASE_URL` and `USERS_AUTH_SECRET`. `usersAdmin()` is the admin's auth provider with the sign-in, forgotten password, reset and invitation screens. `opulon users invite-super-admin --server <file> --email <address>` prints the first Super admin's invitation link. Core adds module `commands` for the `opulon` CLI (`opulon <module id> <command>`) and exports `Composed`; the admin shell gets a sign-out button (`AuthProvider.signOut`), `useAdmin().refresh()` and re-exports `useRoute`/`useRouter`.
- fe35a6d: First public release: the seven packages ship together as 0.1.0, proven by the fixture host on real Workers with Hyperdrive, R2 and the cron trigger.
- 2130809: Breaking: the cms purges cached answers from the Worker's own Workers Cache instead of the zone cache, which never held a Worker's responses. `cloudflareCachePurge()` and its `CMS_CLOUDFLARE_ZONE_ID` / `CMS_CLOUDFLARE_API_TOKEN` settings are gone; put `workersCachePurge(ctx)` in `infra` and set `"cache": { "enabled": true }` in the Wrangler config. A purge also clears a Nuxt site's HTML when it runs in the same Worker and calls the API in-process. A purge refused by the rate limit is retried twice, 12 seconds apart, and Read API answers now carry `s-maxage=3600` (was a day), so a lost purge leaves them stale for an hour at most. On Workers, a Nuxt page is cached publicly only when it calls the new `useCmsPublicPage()` during its render and every cms read was public; every other answer without a Cache-Control, however it was sent, gets `private, no-store` from the new `cmsNitroPlugin(worker)` (`export default defineNitroPlugin(cmsNitroPlugin(worker))`, which replaces wiring `cmsNitroHooks` by hand and throws at setup on a Nitro without `localFetch`), and a host's Cache-Control is never replaced. core: `createWorker` passes the invocation's `ctx` to `infra(env, ctx)` (and `scheduled` accepts it), `WorkerContext` gains the optional `cache`, and an answer without its own `Cache-Control` is sent `private, no-store`, so Workers Cache never stores a session's reads.

### Patch Changes

- 2cfa7cb: `serveAdmin` answers a missing hashed `/admin/assets/*` file with `no-store`, so a request that races a deploy (new `index.html`, assets not yet everywhere) is not kept as a 404 by Workers Cache or the CDN.
- d469616: Better Auth no longer prints its log messages or failing errors whole: an unexpected error fails the request and the Worker logs its names and codes (a Postgres error's SQLSTATE included), and Better Auth's other log lines reach the Effect log with their messages dropped. `describeError` (core) is the redaction both use.

  Sign-in refuses a request whose `Origin` is another site (login CSRF), and a session revoked while Better Auth refreshes it answers as signed out instead of a 500.

- e134aff: Fixes from the redeploy smoke. A revalidated admin file (304) is no longer answered with `index.html`, which broke the logo after the first load. A request that ends in a 5xx logs its cause; Better Auth server errors carry their response body. A rate-limited sign-in reports a `retryAfter` within the window: Better Auth's pool now reads `bigint` as a number. The default admin theme follows Kumiba: neutral grays, a black primary in light mode and a white one in dark mode, unless the brand sets its own.
- 82541fe: Review fixes. users: a session is created atomically with deactivation and password reset (migration 0002), invitations are checked and written under the users/roles lock, one pending invitation per address (migration 0003), and accepting an invitation is rate limited per address and checks the token before hashing the password. cms: redirect paths are decoded and canonical (dot segments, repeated slashes) for writes, CSV import and lookup; backslashes and `//` are refused. emails: the retry cap holds when a last attempt was cut off; public emails use core's content locales (the `contentLocales` option is removed); bodies are sanitized with sanitize-html instead of xss. core: composition refuses the Authorization middleware or a Policy on a public group.
- 0fd36d5: Reject audit Through dates after 9999-12-30 with localized validation and share the default audit page size. Trim exact-match audit filters and ignore whitespace-only values.
