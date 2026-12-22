import { defineCms, fields, type RichTextColor } from '@opulonjs/cms/api'
import { Schema } from 'effect'

const brand = [
  { name: 'primary', label: { en: 'Primary', sk: 'Primárna' }, preview: '#0f766e' },
  { name: 'secondary', label: { en: 'Secondary', sk: 'Sekundárna' }, preview: '#b45309' },
] as const satisfies readonly [RichTextColor, ...RichTextColor[]]

// Client-safe: imported by server/opulon.ts (cms) and admin/modules.ts (cmsAdmin).
export const definitions = defineCms({
  richTextFormats: [{ format: 'highlight', colors: brand }, 'image'],
  sections: {
    hero: {
      label: { en: 'Hero', sk: 'Úvodný blok' },
      fields: {
        title: fields.text({
          label: { en: 'Title', sk: 'Nadpis' },
          required: true,
          maxLength: 120,
        }),
        image: fields.media({ label: { en: 'Image', sk: 'Obrázok' }, accept: 'image' }),
        tone: fields.select({
          label: { en: 'Tone', sk: 'Tón' },
          options: [
            { value: 'light', label: { en: 'Light', sk: 'Svetlý' } },
            { value: 'dark', label: { en: 'Dark', sk: 'Tmavý' } },
          ],
        }),
        accent: fields.custom({
          label: { en: 'Accent colour', sk: 'Farba zvýraznenia' },
          widget: 'color',
          schema: Schema.String.check(Schema.isPattern(/^#[0-9a-f]{6}$/)),
        }),
      },
    },
    stats: {
      label: 'Stats',
      fields: {
        count: fields.number({ label: 'Count', min: 0, max: 1000 }),
        visible: fields.boolean({ label: 'Visible' }),
        note: fields.textarea({ label: 'Note', localized: false }),
      },
    },
    cards: {
      label: { en: 'Cards', sk: 'Karty' },
      fields: {
        heading: fields.text({ label: { en: 'Heading', sk: 'Nadpis' } }),
        more: fields.link({ label: { en: 'More link', sk: 'Odkaz na viac' } }),
        cards: fields.list({
          label: { en: 'Cards', sk: 'Karty' },
          min: 1,
          max: 4,
          item: {
            title: fields.text({ label: { en: 'Title', sk: 'Nadpis' }, required: true }),
            image: fields.media({ label: { en: 'Image', sk: 'Obrázok' }, accept: 'image' }),
            link: fields.link({ label: { en: 'Link', sk: 'Odkaz' } }),
            category: fields.reference({
              label: { en: 'Category', sk: 'Kategória' },
              collection: 'categories',
            }),
            supplier: fields.text({
              label: { en: 'Supplier', sk: 'Dodávateľ' },
              private: true,
            }),
          },
        }),
      },
    },
  },
  systemPages: {
    home: { label: { en: 'Homepage', sk: 'Domovská stránka' }, paths: { en: '/', it: '/' } },
    contact: { label: 'Contact', paths: { en: '/contact', it: '/contatti' } },
  },
  collections: {
    posts: {
      label: { en: 'Posts', sk: 'Články' },
      routed: true,
      filters: ['categories', 'kind'],
      fields: {
        title: fields.text({ label: { en: 'Title', sk: 'Nadpis' }, required: true }),
        body: fields.richText({
          label: { en: 'Body', sk: 'Text' },
          formats: ['highlight', { format: 'textColor', colors: brand }, 'image'],
        }),
        cover: fields.media({ label: { en: 'Cover', sk: 'Obálka' }, accept: 'image' }),
        categories: fields.reference({
          label: { en: 'Categories', sk: 'Kategórie' },
          collection: 'categories',
          many: true,
        }),
        kind: fields.select({
          label: { en: 'Kind', sk: 'Druh' },
          options: [
            { value: 'news', label: { en: 'News', sk: 'Novinky' } },
            { value: 'guide', label: { en: 'Guide', sk: 'Návod' } },
          ],
        }),
        faq: fields.list({
          label: { en: 'Questions', sk: 'Otázky' },
          item: {
            question: fields.text({ label: { en: 'Question', sk: 'Otázka' }, required: true }),
            answer: fields.richText({ label: { en: 'Answer', sk: 'Odpoveď' } }),
          },
        }),
        date: fields.text({ label: { en: 'Date', sk: 'Dátum' }, localized: false, maxLength: 10 }),
        internalNote: fields.textarea({
          label: { en: 'Internal note', sk: 'Interná poznámka' },
          private: true,
        }),
      },
    },
    categories: {
      label: { en: 'Categories', sk: 'Kategórie' },
      fields: { name: fields.text({ label: { en: 'Name', sk: 'Názov' }, required: true }) },
    },
    testimonials: {
      label: 'Testimonials',
      titleField: 'author',
      filters: ['language'],
      fields: {
        quote: fields.textarea({ label: 'Quote', required: true }),
        author: fields.text({ label: 'Author', localized: false }),
        language: fields.select({
          label: 'Written in',
          options: [
            { value: 'en', label: 'English' },
            { value: 'it', label: 'Italian' },
          ],
        }),
        importKey: fields.text({ label: 'Import key', localized: false, private: true }),
      },
    },
    topics: {
      label: { en: 'Topics', sk: 'Témy' },
      defaultSort: 'position:asc',
      filters: ['online'],
      fields: {
        name: fields.text({ label: { en: 'Name', sk: 'Názov' }, required: true }),
        position: fields.number({ label: { en: 'Position', sk: 'Poradie' } }),
        online: fields.boolean({ label: { en: 'Online', sk: 'Online' } }),
        key: fields.text({
          label: { en: 'URL key', sk: 'Kľúč v URL' },
          localized: false,
          pattern: {
            regex: /[a-z0-9]+(?:-[a-z0-9]+)*/,
            message: {
              en: 'Use lowercase letters, digits and dashes.',
              sk: 'Použite malé písmená, číslice a pomlčky.',
            },
          },
          unique: true,
        }),
      },
    },
  },
  settings: {
    phone: fields.text({ label: { en: 'Phone', sk: 'Telefón' }, localized: false }),
    cta: fields.link({ label: { en: 'Call to action', sk: 'Výzva k akcii' } }),
    offices: fields.list({
      label: { en: 'Offices', sk: 'Pobočky' },
      item: {
        city: fields.text({ label: { en: 'City', sk: 'Mesto' }, localized: false, required: true }),
        map: fields.link({ label: { en: 'Map', sk: 'Mapa' }, localized: true }),
      },
    }),
    bookingLink: fields.link({
      label: { en: 'Booking link', sk: 'Rezervačný odkaz' },
      private: true,
    }),
    discounts: fields.list({
      label: { en: 'Discounts', sk: 'Zľavy' },
      private: true,
      item: {
        code: fields.text({ label: { en: 'Code', sk: 'Kód' }, localized: false }),
        price: fields.number({ label: { en: 'Price', sk: 'Cena' } }),
      },
    }),
  },
  menus: {
    main: { label: { en: 'Main menu', sk: 'Hlavné menu' } },
    footer: { label: { en: 'Footer', sk: 'Päta' }, depth: 1 },
  },
  templates: {
    landing: {
      label: { en: 'Landing page', sk: 'Vstupná stránka' },
      description: {
        en: 'A hero, key numbers and an introduction.',
        sk: 'Úvodný blok, čísla a úvodný text.',
      },
      sections: [
        { type: 'hero', data: { title: { en: 'Welcome', it: 'Benvenuti' }, tone: 'dark' } },
        { type: 'stats', data: { count: 120, visible: true, note: 'Happy customers' } },
        { type: 'rich_text', data: { body: { en: '<p>Tell visitors what you offer.</p>' } } },
      ],
    },
  },
})

export const contentLocales = ['en', 'it'] as const
