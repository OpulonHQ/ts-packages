import { defineCms, fields } from '@opulonjs/cms/api'
import {
  CmsRichText,
  type ResolvedLink,
  type ResolvedMedia,
  type SectionData,
  sectionComponents,
} from '@opulonjs/cms/site'
import { Schema } from 'effect'
import { defineComponent } from 'vue'
import type { definitions } from '../../cms/definitions.ts'

// Stand-ins: only their type matters here.
/* eslint-disable vue/one-component-per-file */
const Hero = defineComponent({})
const Stats = defineComponent({})
const Cards = defineComponent({})

sectionComponents<typeof definitions>({ hero: Hero, stats: Stats, cards: Cards })
sectionComponents<typeof definitions>({
  hero: Hero,
  stats: Stats,
  cards: Cards,
  rich_text: CmsRichText,
})

// @ts-expect-error: no component for the `stats` section type
sectionComponents<typeof definitions>({ hero: Hero, cards: Cards })

// @ts-expect-error: `banner` is not a section type of the definitions
sectionComponents<typeof definitions>({ hero: Hero, stats: Stats, cards: Cards, banner: Hero })

defineCms({
  sections: { hero: { label: 'Hero', fields: {} } },
  systemPages: {},
  templates: { landing: { label: 'Landing', sections: [{ type: 'hero' }, { type: 'rich_text' }] } },
})
defineCms({
  sections: { hero: { label: 'Hero', fields: {} } },
  systemPages: {},
  // @ts-expect-error: `banner` is not a section type of the definitions
  templates: { landing: { label: 'Landing', sections: [{ type: 'banner' }] } },
})

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
type Expect<T extends true> = T
type HeroData = SectionData<typeof definitions, 'hero'>
type Card = NonNullable<SectionData<typeof definitions, 'cards'>['cards']>[number]

export type InferredSectionData = [
  Expect<Equal<HeroData['title'], string | null | undefined>>,
  Expect<Equal<HeroData['image'], ResolvedMedia | null | undefined>>,
  Expect<Equal<HeroData['tone'], 'light' | 'dark' | null | undefined>>,
  Expect<Equal<Card['id'], string>>,
  Expect<Equal<Card['data']['title'], string | null | undefined>>,
  Expect<Equal<Card['data']['image'], ResolvedMedia | null | undefined>>,
  Expect<Equal<Card['data']['link'], ResolvedLink | null | undefined>>,
  Expect<Equal<SectionData<typeof definitions, 'cards'>['more'], ResolvedLink | null | undefined>>,
  Expect<Equal<keyof Card['data'], 'title' | 'image' | 'link' | 'category'>>,
]

export const priced = defineCms({
  sections: {
    offer: {
      label: 'Offer',
      fields: {
        name: fields.text({ label: 'Name' }),
        text: fields.text({ label: 'Text', private: true }),
        textarea: fields.textarea({ label: 'Textarea', private: true }),
        richText: fields.richText({ label: 'Rich text', private: true }),
        number: fields.number({ label: 'Number', private: true }),
        select: fields.select({
          label: 'Select',
          private: true,
          options: [{ value: 'a', label: 'A' }],
        }),
        boolean: fields.boolean({ label: 'Boolean', private: true }),
        media: fields.media({ label: 'Media', private: true }),
        link: fields.link({ label: 'Link', private: true }),
        reference: fields.reference({ label: 'Reference', private: true, collection: 'posts' }),
        custom: fields.custom({
          label: 'Custom',
          private: true,
          widget: 'color',
          schema: Schema.String,
        }),
        list: fields.list({
          label: 'List',
          private: true,
          item: { note: fields.text({ label: 'Note' }) },
        }),
      },
    },
  },
  systemPages: {},
  collections: { posts: { label: 'Posts', fields: {} } },
})
export type PrivateFieldsAreNotPromised = Expect<
  Equal<keyof SectionData<typeof priced, 'offer'>, 'name'>
>
// @ts-expect-error: `price` is not a field of a card
export type NoSuchItemField = Card['data']['price']

// @ts-expect-error: text colour has no form without colours
fields.richText({ label: 'Body', formats: ['textColor'] })
