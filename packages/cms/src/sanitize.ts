import sanitizeHtml from 'sanitize-html'
import {
  type Field,
  type FieldGroup,
  formatName,
  type Link,
  type PageLocale,
  type RichTextFormat,
  type RichTextFormatName,
} from './api.ts'
import { urlPattern, uuid } from './document-rules.ts'
import { isRecord, listItems } from './localize.ts'

const allowedTags = [
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'a',
  'ul',
  'ol',
  'li',
  'h2',
  'h3',
  'blockquote',
]
const formatRules: Record<RichTextFormatName, { readonly tag: string; readonly bare: boolean }> = {
  highlight: { tag: 'mark', bare: true },
  textColor: { tag: 'span', bare: false },
  image: { tag: 'img', bare: false },
}
const headingId = /^[A-Za-z0-9_-]{1,64}$/
const options: sanitizeHtml.IOptions = {
  allowedAttributes: { a: ['href', 'target', 'rel'], h2: ['id'], h3: ['id'] },
  transformTags: {
    a: (tagName, { href, target }) => ({
      tagName,
      attribs: {
        ...(target === '_blank' ? { target, rel: 'noopener noreferrer' } : {}),
        ...(href === undefined ? {} : { href }),
      },
    }),
  },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowProtocolRelative: false,
  // Text of dropped tags stays, except for these, whose content is never text.
  nonTextTags: ['script', 'style', 'textarea', 'option', 'noscript', 'iframe', 'object', 'svg'],
}

const sanitize = (html: string, formats: ReadonlyArray<RichTextFormat>): string | null => {
  const colored = new Map(
    formats.flatMap((entry) => {
      if (typeof entry === 'string') return []
      const { tag, bare } = formatRules[entry.format]
      return [[tag, { bare, names: entry.colors.map((color) => color.name) }] as const]
    }),
  )
  const ids = new Set<string>()
  const heading: sanitizeHtml.Transformer = (tagName, { id }) => {
    const attribs: sanitizeHtml.Attributes = {}
    if (id !== undefined && headingId.test(id) && !ids.has(id)) {
      ids.add(id)
      attribs.id = id
    }
    return { tagName, attribs }
  }
  const clean = sanitizeHtml(html, {
    ...options,
    transformTags: { ...options.transformTags, h2: heading, h3: heading },
    allowedTags: [...allowedTags, ...formats.map((entry) => formatRules[formatName(entry)].tag)],
    allowedAttributes: {
      ...options.allowedAttributes,
      ...Object.fromEntries([...colored.keys()].map((tag) => [tag, ['data-color']])),
      img: ['data-media'],
    },
    exclusiveFilter: ({ tag, attribs }) => {
      if (tag === 'img') return !uuid.test(attribs['data-media'] ?? '')
      const rule = colored.get(tag)
      if (!rule) return false
      const name = attribs['data-color']
      return (name === undefined ? rule.bare : rule.names.includes(name)) ? false : 'excludeTag'
    },
  })
    .replace(/(<img [^>]*?) \/>/g, '$1>')
    .trim()
  return clean === '' || clean === '<p></p>' ? null : clean
}

/** Sanitizes editor HTML against the allowlist; empty results become null. */
export const sanitizeRichText = (html: string): string | null => sanitize(html, [])

export const maxJsonLdLength = 20_000

export const cleanLocaleText = (given: PageLocale): PageLocale => {
  const keywords = given.seo.keywords?.trim().slice(0, 500)
  const canonical = given.seo.canonical?.trim().slice(0, 2048)
  const jsonLd = given.seo.jsonLd?.trim()
  return {
    path: given.path.trim(),
    available: given.available,
    seo: {
      title: given.seo.title.trim().slice(0, 300),
      description: given.seo.description.trim().slice(0, 1000),
      image: given.seo.image,
      noindex: given.seo.noindex,
      ...(keywords ? { keywords } : {}),
      ...(canonical ? { canonical } : {}),
      ...(jsonLd ? { jsonLd } : {}),
    },
  }
}

export const present = (value: unknown) => value !== null && value !== undefined && value !== ''

export const isLink = (value: unknown): value is Link =>
  isRecord(value) && typeof value.type === 'string'

const cleanUrlLink = (url: string) => {
  const trimmed = url.trim()
  return urlPattern.test(trimmed) ? { type: 'url', url: trimmed } : null
}

const cleanValue = (field: Field, value: unknown) =>
  field.kind === 'richText' && typeof value === 'string'
    ? sanitize(value, field.formats ?? [])
    : field.kind === 'link' &&
        isLink(value) &&
        value.type === 'url' &&
        typeof value.url === 'string'
      ? cleanUrlLink(value.url)
      : value

export const cleanFields = (
  group: FieldGroup,
  data: Readonly<Record<string, unknown>>,
  locales: ReadonlyArray<string>,
) => {
  const out: Record<string, unknown> = {}
  for (const [name, field] of Object.entries(group.fields)) {
    const value = data[name]
    if (!present(value)) continue
    if (field.kind === 'list') {
      const ids = new Set<string>()
      const items = listItems(value).map((item) => {
        const id = uuid.test(item.id) && !ids.has(item.id) ? item.id : crypto.randomUUID()
        ids.add(id)
        return { id, data: cleanFields({ fields: field.item ?? {} }, item.data, locales) }
      })
      if (items.length > 0) out[name] = items
    } else if (field.localized) {
      const values = Object.fromEntries(
        Object.entries(isRecord(value) ? value : {})
          .filter(([locale]) => locales.includes(locale))
          .map(([locale, v]) => [locale, cleanValue(field, v)])
          .filter(([, v]) => present(v)),
      )
      if (Object.keys(values).length > 0) out[name] = values
    } else {
      const v = cleanValue(field, value)
      if (present(v)) out[name] = v
    }
  }
  return out
}
