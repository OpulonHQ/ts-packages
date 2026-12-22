export const emailsPermissions = ['emails.log.view', 'emails.templates.manage'] as const

export const emailsAuditActions = [
  { key: 'emails.template.overridden', subject: 'email_template' },
  { key: 'emails.template.reset', subject: 'email_template' },
  { key: 'emails.template.enabled', subject: 'email_template' },
  { key: 'emails.template.disabled', subject: 'email_template' },
  { key: 'emails.template.test_sent', subject: 'email_template' },
] as const
