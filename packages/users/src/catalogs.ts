export const usersPermissions = ['users.manage', 'users.roles.manage'] as const

export const usersAuditActions = [
  { key: 'users.signed_in', subject: 'user' },
  { key: 'users.sign_in_failed', subject: 'user' },
  { key: 'users.signed_out', subject: 'user' },
  { key: 'users.password_confirmation_failed', subject: 'user' },
  { key: 'users.invited', subject: 'invitation' },
  { key: 'users.invitation_revoked', subject: 'invitation' },
  { key: 'users.invitation_link_copied', subject: 'invitation' },
  { key: 'users.invitation_accepted', subject: 'user' },
  { key: 'users.imported', subject: 'user' },
  { key: 'users.password_reset_requested', subject: 'user' },
  { key: 'users.password_reset', subject: 'user' },
  { key: 'users.password_changed', subject: 'user' },
  { key: 'users.role_created', subject: 'role' },
  { key: 'users.role_updated', subject: 'role' },
  { key: 'users.role_deleted', subject: 'role' },
  { key: 'users.updated', subject: 'user' },
  { key: 'users.roles_assigned', subject: 'user' },
  { key: 'users.deactivated', subject: 'user' },
  { key: 'users.reactivated', subject: 'user' },
  { key: 'users.locale_changed', subject: 'user' },
] as const
