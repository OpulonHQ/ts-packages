import {
  CmsSections,
  createCmsClient,
  type ItemPreview,
  type PagePreview,
  type PublicData,
  type ResolveResult,
  type SectionData,
  sectionComponents,
  useCmsLivePreview,
} from '@opulonjs/cms/site'
import { createApp, defineComponent, type FunctionalComponent, h, shallowRef } from 'vue'
import type { definitions } from '../cms/definitions.ts'

const text = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : ''

type SectionProps = { data: PublicData }

const Hero: FunctionalComponent<SectionProps> = (props) =>
  h('section', { class: `hero-${text(props.data['tone']) || 'light'}` }, [
    h('h1', { 'data-cms-field': 'title' }, text(props.data['title'])),
    h('p', { 'data-cms-field': 'tone' }, text(props.data['tone'])),
  ])
Hero.props = ['data']

const Stats: FunctionalComponent<SectionProps> = (props) =>
  h('section', [
    h('strong', { 'data-cms-field': 'count' }, text(props.data['count'])),
    h('p', { 'data-cms-field': 'note' }, text(props.data['note'])),
  ])
Stats.props = ['data']

const Cards: FunctionalComponent<{ data: SectionData<typeof definitions, 'cards'> }> = (props) =>
  h('section', [
    h('h2', { 'data-cms-field': 'heading' }, text(props.data.heading)),
    h(
      'ul',
      { 'data-cms-field': 'cards' },
      (props.data.cards ?? []).map((card) =>
        h('li', { key: card.id }, [
          card.data.link?.href
            ? h('a', { href: card.data.link.href }, text(card.data.title))
            : text(card.data.title),
        ]),
      ),
    ),
  ])
Cards.props = ['data']

const components = sectionComponents<typeof definitions>({ hero: Hero, stats: Stats, cards: Cards })
const params = new URLSearchParams(location.search)
const cms = createCmsClient({ fetch: (input, init) => fetch(input, init) })

const token = params.get('token') ?? undefined

const failure = () =>
  h(
    'p',
    { role: 'alert' },
    'This page preview could not be loaded. Sign in to the admin and reload, or ask for a new link.',
  )

const ItemApp = defineComponent(() => {
  const item = shallowRef<ItemPreview>()
  const failed = shallowRef(false)
  cms.previewItem(params.get('preview') ?? '', params.get('locale') ?? undefined, token).then(
    (preview) => (item.value = preview),
    () => (failed.value = true),
  )
  return () =>
    item.value
      ? h('article', [h('h1', text(item.value.data['title']))])
      : failed.value
        ? failure()
        : null
})

const App = defineComponent(() => {
  const initial = shallowRef<PagePreview>()
  const failed = shallowRef(false)
  cms.previewPage(params.get('preview') ?? '', params.get('locale') ?? undefined, token).then(
    (preview) => (initial.value = preview),
    () => (failed.value = true),
  )
  const preview = useCmsLivePreview(initial, { adminOrigin: location.origin })
  return () =>
    preview.value
      ? h(CmsSections, { sections: preview.value.sections, components })
      : failed.value
        ? failure()
        : null
})

const LiveApp = defineComponent(() => {
  const resolved = shallowRef<ResolveResult>()
  void cms
    .resolve(location.pathname.replace(/^\/site/, '') || '/')
    .then((result) => (resolved.value = result))
  return () => {
    const live = resolved.value
    if (!live) return null
    if (live.kind === 'page')
      return h('main', { 'data-live': 'page' }, [
        h(CmsSections, { sections: live.sections, components }),
      ])
    if (live.kind === 'item')
      return h('main', { 'data-live': 'item' }, [h('h1', text(live.data['title']))])
    return h('p', { role: 'alert' }, 'Nothing is published at this address.')
  }
})

createApp(params.has('preview') ? (params.has('collection') ? ItemApp : App) : LiveApp).mount(
  '#app',
)
