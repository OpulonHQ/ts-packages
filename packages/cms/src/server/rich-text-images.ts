import type { ResolvedMedia } from '@opulonjs/media/server'
import type { Field } from '../api.ts'
import { escape } from './sitemap-xml.ts'

const image = /<img data-media="([^"]*)">/g

const isRichText = (field: Field, value: unknown): value is string =>
  field.kind === 'richText' && typeof value === 'string'

export const imageIds = (field: Field, value: unknown) =>
  isRichText(field, value) ? [...value.matchAll(image)].map((match) => match[1]!) : []

export const resolveImages = (
  field: Field,
  value: unknown,
  media: (id: string) => ResolvedMedia | null | undefined,
) => {
  if (!isRichText(field, value)) return value
  return value.replace(image, (_, id: string) => {
    const item = media(id)
    if (!item || item.mime === 'application/pdf') return ''
    const attributes = {
      src: item.url,
      srcset: item.srcset,
      width: item.width,
      height: item.height,
      alt: item.alt,
    }
    return `<img ${Object.entries(attributes)
      .map(([name, value]) => `${name}="${escape(String(value ?? ''))}"`)
      .join(' ')}>`
  })
}
