import type { CmsDefinitions, FieldGroup, FieldKind, Link, TextPattern } from './definitions.ts'

export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
export const maxSections = 200
/** Characters of a locale-relative path, for pages, items and redirects alike: what a write
 *  accepts, `resolve` answers (after the locale prefix). */
export const maxPathLength = 1024

export const urlPattern = /^(?:https?:\/\/|mailto:|tel:|\/(?!\/)|#)\S*$/i

const sortableKinds: ReadonlySet<FieldKind> = new Set(['text', 'number', 'select', 'custom'])

export const fieldSortRule =
  '"<field>:asc" or "<field>:desc" with a text, number, select or custom field that is not localized'

export const parseFieldSort = (
  { fields }: FieldGroup,
  sort: string,
): { readonly field: string; readonly direction: 'asc' | 'desc' } | undefined => {
  const [, name = '', direction] = /^(.+):(asc|desc)$/.exec(sort) ?? []
  const field = Object.hasOwn(fields, name) ? fields[name] : undefined
  return field && !field.localized && sortableKinds.has(field.kind)
    ? { field: name, direction: direction === 'asc' ? 'asc' : 'desc' }
    : undefined
}

export const breaksPattern = ({ regex }: TextPattern, value: unknown) =>
  typeof value === 'string' && value !== '' && !regex.test(value)

export const linkProblem = (
  definitions: Pick<CmsDefinitions, 'systemPages'>,
  link: Link,
): string | undefined => {
  switch (link.type) {
    case 'page':
    case 'item':
      return uuid.test(link.id) ? undefined : `The link points at no ${link.type}.`
    case 'system':
      return Object.hasOwn(definitions.systemPages, link.key)
        ? undefined
        : `The link points at the unknown system page "${link.key}".`
    case 'url':
      return urlPattern.test(link.url.trim())
        ? undefined
        : `The link URL "${link.url}" must start with https://, mailto:, tel: or "/".`
  }
}
