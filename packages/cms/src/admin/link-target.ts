import type { CmsDefinitions, FieldGroup, Item, Page } from '../api.ts'
import { listItems, localizeValue } from '../localize.ts'
import { documentPath, publishedOrDraft } from './use-cms.ts'

export interface LinkTarget {
  readonly path: string
  readonly headings: ReadonlyArray<{ readonly id: string; readonly text: string }>
  readonly hasHeadingsWithoutId: boolean
}

type Data = Readonly<Record<string, unknown>>

const own = (groups: Readonly<Record<string, FieldGroup>>, key: string): FieldGroup =>
  (Object.hasOwn(groups, key) ? groups[key] : undefined) ?? { fields: {} }

const richTexts = (
  { fields }: FieldGroup,
  data: Data,
  locale: string,
  fallback: string,
): ReadonlyArray<string> =>
  Object.entries(fields).flatMap(([name, field]) => {
    if (field.private) return []
    if (field.kind === 'list')
      return listItems(data[name]).flatMap((item) =>
        richTexts({ fields: field.item ?? {} }, item.data, locale, fallback),
      )
    if (field.kind !== 'richText') return []
    const html = localizeValue(field, data[name], locale, fallback)
    return typeof html === 'string' ? [html] : []
  })

export const linkTarget = (
  definitions: CmsDefinitions,
  locales: ReadonlyArray<string>,
  document: Page | Item,
  locale: string,
): LinkTarget | undefined => {
  const path = documentPath(locales, document, locale)
  if (path === undefined) return undefined
  const read = (group: FieldGroup, data: Data) => richTexts(group, data, locale, locales[0]!)
  const texts =
    'collection' in document
      ? read(
          own(definitions.collections, document.collection),
          publishedOrDraft(document, locale).data,
        )
      : publishedOrDraft(document, locale)
          .sections.filter((section) => !section.hidden)
          .flatMap((section) => read(own(definitions.sections, section.type), section.data))
  const shown = new DOMParser().parseFromString(texts.join(''), 'text/html')
  const headings = [...shown.querySelectorAll('h2, h3')].filter(
    (heading) => heading.textContent.trim() !== '',
  )
  return {
    path,
    headings: headings
      .filter((heading) => shown.getElementById(heading.id) === heading)
      .map((heading) => ({ id: heading.id, text: heading.textContent.trim() })),
    hasHeadingsWithoutId: headings.some((heading) => heading.id === ''),
  }
}
