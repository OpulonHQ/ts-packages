# Modules are described twice, by id, and other packages' extension points are contributions

Every module, whether a package or a host module, has one id that prefixes its schema, API group, permission keys, audit actions, messages and admin routes. It is described once for the server (`defineModule` in core) and once for the admin (`defineAdminModule` in admin). The host composes two lists, one per bundle. The two lists are linked only by id and a shared build id. The shell imports no module implementation; its shared module contract is the client-safe `core/api`. Core's contract holds only what core owns: API, layers, migrations, permissions, audit actions, scheduled tasks. Extension points that belong to another package (email templates, sitemap sources) are contributions, built with that package's helper and collected by it. A contributor must therefore depend on the owner. cms definitions are host options passed to both bundles from one client-safe file, not contributions. Authorization fails closed: composition rejects any non-public endpoint that lacks the auth middleware and exactly one declared policy, and privileged services check permissions again.

We rejected core knowing every extension point (it would stop being minimal and framework-neutral), the host hand-wiring each one into the owner's options (a package could not ship its own templates), and serving cms definitions to the admin as JSON (loses types). One composition entry for both bundles is impossible, since server and browser code cannot share it. Decided in TSPACK-7, reviewed independently by gpt-6.1-sol and gpt-6-astra.

TSPACK-41 extends the existing `core/api` contract with audit schemas so the shell shares the authoritative schema instead of mirroring it. The Audit log screen and reusable AuditTimeline belong to admin, keeping frontend dependencies out of core. A host's `core.audit` route replaces the built-in route and navigation entry.

TSPACK-43 makes admin route names and UI component names host-facing contracts: renaming one breaks hosts' copy-in overrides.

TSPACK-54 adds an optional `install(app)` to the admin module. `createAdmin` calls it once for each app, so what a module provides also reaches a host's override of its routes; a wrapper around the route's own component does not. The composables and components that `@opulonjs/cms/admin/screens` exports for copied cms screens are host-facing contracts too. They have their own entry because exporting them from `@opulonjs/cms/admin` put screen code in the admin's first load.

Audit reads mask IP addresses and user agents past the configured IP retention window independently of the retention task. Server queries cap the offset at 10,000; the audit screen and timeline bound their page controls while retaining the actual match count and explaining the accessible history window.

Composition reserves the module IDs `me` and `audit` for core’s root API routes. This breaks hosts that use either ID: those modules must be renamed before upgrading. Renaming requires migration of the module's schema and data, migration history, permission keys and audit-action keys.

The ui DataTable exposes an optional `maxPage` prop and `error` and `pagination-limit` slots so callers can bound navigation and supply one failure message and a history-limit explanation.

TSPACK-63 keeps a module's permission and audit-action lists in its `catalogs.ts`, which imports nothing. The module's `/api` re-exports them, and its admin definition, which loads with the admin entry, imports them from `catalogs.ts`: importing them from `/api` would put the HttpApi group in the first load.
