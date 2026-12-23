export const cmsPermissions = [
  'cms.pages.view',
  /** Create pages, edit drafts, delete pages that are not system pages. */
  'cms.pages.edit',
  /** Publish and unpublish. */
  'cms.pages.publish',
  'cms.collections.view',
  /** Create items, edit drafts, delete items. */
  'cms.collections.edit',
  'cms.collections.publish',
  /** Site settings and menus. */
  'cms.site.view',
  'cms.site.edit',
  'cms.site.publish',
  'cms.redirects.view',
  /** Create, edit, delete and import redirects. */
  'cms.redirects.edit',
  /** Open pages published for signed-in staff only, on the site. No access to the admin's cms. */
  'cms.restricted.view',
] as const

/** Publish, restore and removal actions; routine draft saves are not audited. */
export const cmsAuditActions = [
  { key: 'cms.page.restored', subject: 'page' },
  { key: 'cms.page.published', subject: 'page' },
  { key: 'cms.page.unpublished', subject: 'page' },
  { key: 'cms.page.deleted', subject: 'page' },
  { key: 'cms.page.shareLinkCreated', subject: 'page' },
  { key: 'cms.page.shareLinkRevoked', subject: 'page' },
  { key: 'cms.item.restored', subject: 'item' },
  { key: 'cms.item.published', subject: 'item' },
  { key: 'cms.item.unpublished', subject: 'item' },
  { key: 'cms.item.deleted', subject: 'item' },
  { key: 'cms.item.shareLinkCreated', subject: 'item' },
  { key: 'cms.item.shareLinkRevoked', subject: 'item' },
  { key: 'cms.settings.restored', subject: 'settings' },
  { key: 'cms.settings.published', subject: 'settings' },
  { key: 'cms.settings.unpublished', subject: 'settings' },
  { key: 'cms.menu.restored', subject: 'menu' },
  { key: 'cms.menu.published', subject: 'menu' },
  { key: 'cms.menu.unpublished', subject: 'menu' },
  { key: 'cms.redirect.created', subject: 'redirect' },
  { key: 'cms.redirect.updated', subject: 'redirect' },
  { key: 'cms.redirect.deleted', subject: 'redirect' },
  /** One event per CSV import, with the counts in `context`. */
  { key: 'cms.redirect.imported', subject: 'redirect' },
] as const
