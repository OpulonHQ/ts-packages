export const mediaPermissions = [
  'media.view',
  /** Also covers editing alt text and captions and replacing files. */
  'media.upload',
  'media.archive',
] as const

export const mediaAuditActions = [
  { key: 'media.item.uploaded', subject: 'media' },
  { key: 'media.item.replaced', subject: 'media' },
  { key: 'media.item.updated', subject: 'media' },
  { key: 'media.item.archived', subject: 'media' },
  { key: 'media.item.restored', subject: 'media' },
] as const
