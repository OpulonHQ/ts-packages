import { expect, onTestFinished, test } from 'vitest'
import { createApp, defineComponent, h, reactive } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import FieldRichText from '../src/components/Field/RichText.vue'
import RichTextControl from '../src/components/RichTextControl.vue'
import {
  defaultRichTextToolbar,
  type RichTextButton,
  type RichTextColorTool,
  type RichTextTool,
} from '../src/fields.ts'
import { UApp, uiPlugin } from '../src/index.ts'

test('a mounted rich text control follows disabled in both directions, editable and announced', async ({
  onTestFinished,
}) => {
  const state = reactive({ value: '<p>stored</p>', disabled: true })
  const root = defineComponent(
    () => () =>
      h(UApp, null, {
        default: () =>
          h(RichTextControl, {
            modelValue: state.value,
            disabled: state.disabled,
          }),
      }),
  )
  document.body.innerHTML = '<div id="rich-text"></div>'
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: defineComponent(() => () => h('div')) }],
  })
  const app = createApp(root).use(uiPlugin).use(router)
  app.mount('#rich-text')
  onTestFinished(() => app.unmount())
  const editable = () => document.querySelector('.ProseMirror')?.getAttribute('contenteditable')
  const announced = () => document.querySelector('.ProseMirror')?.getAttribute('aria-disabled')

  await expect.poll(() => document.querySelector('.ProseMirror')?.textContent).toBe('stored')
  expect(editable()).toBe('false')
  await expect.poll(announced).toBe('true')
  state.disabled = false
  await expect.poll(editable).toBe('true')
  expect(announced()).toBe('false')
  state.disabled = true
  await expect.poll(editable).toBe('false')
  await expect.poll(announced).toBe('true')
})

test('a rich text field names its editable area by the label and describes it by the field hint', async ({
  onTestFinished,
}) => {
  const root = defineComponent(
    () => () =>
      h(UApp, null, {
        default: () =>
          h(FieldRichText, {
            modelValue: '<p>Testo</p>',
            name: 'body.it',
            label: 'Text',
            srHint: 'Italian',
          }),
      }),
  )
  document.body.innerHTML = '<div id="rich-text-field"></div>'
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: defineComponent(() => () => h('div')) }],
  })
  const app = createApp(root).use(uiPlugin).use(router)
  app.mount('#rich-text-field')
  onTestFinished(() => app.unmount())
  const editable = () => document.querySelector<HTMLElement>('.ProseMirror')
  await expect.poll(() => editable()?.getAttribute('aria-label')).toBe('Text')
  const ids = editable()!.getAttribute('aria-describedby')?.split(' ') ?? []
  expect(ids.map((id) => document.getElementById(id)?.textContent?.trim())).toContain('Italian')

  document.querySelector<HTMLButtonElement>('button[aria-label="Link"]')?.click()
  const toggle = () => document.querySelector<HTMLButtonElement>('button[role="switch"]')
  await expect.poll(toggle).not.toBeNull()
  expect(document.querySelectorAll(`[id="${toggle()!.id}"]`)).toHaveLength(1)
  expect(document.querySelector(`label[for="${toggle()!.id}"]`)?.textContent.trim()).toBe(
    'Open in new tab',
  )
})

test.each<[string, ReadonlyArray<RichTextButton> | undefined, boolean]>([
  ['the default toolbar has no Highlight button and drops a stored mark', undefined, false],
  [
    'a toolbar with highlight has the button and keeps the mark',
    [...defaultRichTextToolbar, 'highlight'],
    true,
  ],
])('%s', async (_, toolbar, highlighted) => {
  const root = defineComponent(
    () => () =>
      h(UApp, null, {
        default: () =>
          h(RichTextControl, {
            modelValue: '<p><mark>x</mark><span data-color="primary">y</span></p>',
            toolbar,
          }),
      }),
  )
  document.body.innerHTML = '<div id="rich-text-highlight"></div>'
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: defineComponent(() => () => h('div')) }],
  })
  const app = createApp(root).use(uiPlugin).use(router)
  app.mount('#rich-text-highlight')
  onTestFinished(() => app.unmount())
  const editable = () => document.querySelector('.ProseMirror')

  await expect.poll(() => editable()?.textContent).toBe('xy')
  expect(document.querySelector('button[aria-label="Bold"]')).not.toBeNull()
  expect(document.querySelector('button[aria-label="Text colour"]')).toBeNull()
  expect(editable()?.querySelector('span[data-color]')).toBeNull()
  const button = document.querySelector<HTMLButtonElement>('button[aria-label="Highlight"]')
  expect(button !== null).toBe(highlighted)
  if (button) expect(button.disabled).toBe(false)
  expect(editable()?.querySelector('mark') !== null).toBe(highlighted)
})

const colors: RichTextColorTool['colors'] = [
  { name: 'primary', label: 'Primary', preview: 'rgb(15, 118, 110)' },
  { name: 'secondary', label: 'Secondary', preview: 'rgb(180, 83, 9)' },
]

const mountColors = (
  stored: string,
  toolbar: ReadonlyArray<RichTextTool>,
  props: { newTabLinks?: boolean } = {},
) => {
  const state = reactive<{ value: string | null }>({ value: stored })
  const root = defineComponent(
    () => () =>
      h(UApp, null, {
        default: () =>
          h(RichTextControl, {
            modelValue: state.value,
            'onUpdate:modelValue': (value: string | null | undefined) =>
              (state.value = value ?? null),
            toolbar,
            ...props,
          }),
      }),
  )
  document.body.innerHTML = '<div id="rich-text-colors"></div>'
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: defineComponent(() => () => h('div')) }],
  })
  const app = createApp(root).use(uiPlugin).use(router)
  app.mount('#rich-text-colors')
  onTestFinished(() => app.unmount())
  return state
}
const editable = () => document.querySelector<HTMLElement>('.ProseMirror')
const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find(
    (candidate) =>
      candidate.getAttribute('aria-label') === name || candidate.textContent.trim() === name,
  )
const selectAll = () => {
  const paragraph = editable()?.querySelector('p')
  if (!paragraph) throw new Error('the editor has no paragraph')
  editable()?.focus()
  document.getSelection()?.selectAllChildren(paragraph)
  document.dispatchEvent(new Event('selectionchange'))
}

test('a colour tool lists its colours by label and writes the chosen name, never a style', async () => {
  const state = mountColors('<p>word</p>', [
    ...defaultRichTextToolbar,
    { format: 'textColor', colors },
    { format: 'highlight', colors },
  ])
  await expect.poll(() => editable()?.textContent).toBe('word')
  expect(button('Primary')).toBeUndefined()

  selectAll()
  button('Text colour')?.click()
  await expect.poll(() => button('Secondary')).toBeDefined()
  expect(button('Primary')).toBeDefined()
  expect(button('Remove colour')).toBeDefined()
  button('Secondary')?.click()
  await expect.poll(() => state.value).toBe('<p><span data-color="secondary">word</span></p>')
  expect(editable()?.querySelector<HTMLElement>('span[data-color="secondary"]')?.style.color).toBe(
    'rgb(180, 83, 9)',
  )

  button('Text colour')?.click()
  await expect.poll(() => button('Secondary')?.getAttribute('aria-pressed')).toBe('true')
  expect(button('Primary')?.getAttribute('aria-pressed')).toBe('false')
  button('Text colour')?.click()
  await expect.poll(() => button('Secondary')).toBeUndefined()

  selectAll()
  button('Highlight')?.click()
  await expect.poll(() => button('Primary')).toBeDefined()
  button('Primary')?.click()
  await expect
    .poll(() => state.value)
    .toBe('<p><span data-color="secondary"><mark data-color="primary">word</mark></span></p>')
  expect(
    editable()?.querySelector<HTMLElement>('mark[data-color="primary"]')?.style.backgroundColor,
  ).toBe('rgb(15, 118, 110)')
  expect(state.value).not.toContain('style')

  selectAll()
  button('Highlight')?.click()
  await expect.poll(() => button('Remove colour')).toBeDefined()
  button('Remove colour')?.click()
  await expect.poll(() => state.value).toBe('<p><span data-color="secondary">word</span></p>')
})

test('a colour tool shows a stored colour it allows and plain text for one it does not', async () => {
  mountColors(
    '<p><span data-color="primary">a</span><span data-color="evil">b</span><span>c</span>' +
      '<mark data-color="evil">d</mark><mark>e</mark></p>',
    [
      { format: 'textColor', colors },
      { format: 'highlight', colors },
    ],
  )
  await expect.poll(() => editable()?.textContent).toBe('abcde')
  expect([...(editable()?.querySelectorAll('span, mark') ?? [])].map((el) => el.outerHTML)).toEqual(
    ['<span data-color="primary" style="color: rgb(15, 118, 110);">a</span>', '<mark>e</mark>'],
  )
})

const linkUrl = () => document.querySelector<HTMLInputElement>('input[type="url"]')
const newTab = () => document.querySelector<HTMLButtonElement>('button[role="switch"]')
const typeUrl = (url: string) => {
  const input = linkUrl()
  if (!input) throw new Error('the link popover is closed')
  input.value = url
  input.dispatchEvent(new Event('input'))
}

test('a link opens in a new tab only when the switch is on, and turning it off removes the target', async () => {
  const state = mountColors('<p>word</p>', defaultRichTextToolbar)
  await expect.poll(() => editable()?.textContent).toBe('word')

  selectAll()
  button('Link')?.click()
  await expect.poll(linkUrl).not.toBeNull()
  expect(newTab()?.getAttribute('aria-checked')).toBe('false')
  expect(newTab()?.closest('div')?.parentElement?.textContent).toContain('Open in new tab')
  typeUrl('https://example.test/x')
  button('Apply')?.click()
  await expect.poll(() => state.value).toBe('<p><a href="https://example.test/x">word</a></p>')

  selectAll()
  button('Link')?.click()
  await expect.poll(linkUrl).not.toBeNull()
  newTab()?.click()
  await expect.poll(() => newTab()?.getAttribute('aria-checked')).toBe('true')
  button('Apply')?.click()
  await expect
    .poll(() => state.value)
    .toBe(
      '<p><a target="_blank" rel="noopener noreferrer" href="https://example.test/x">word</a></p>',
    )

  selectAll()
  button('Link')?.click()
  await expect.poll(() => newTab()?.getAttribute('aria-checked')).toBe('true')
  expect(linkUrl()?.value).toBe('https://example.test/x')
  newTab()?.click()
  await expect.poll(() => newTab()?.getAttribute('aria-checked')).toBe('false')
  button('Apply')?.click()
  await expect.poll(() => state.value).toBe('<p><a href="https://example.test/x">word</a></p>')
})

test('a stored link without a target is shown and written back unchanged', async () => {
  const state = mountColors('<p><a href="https://example.test/x">word</a> more</p>', [
    ...defaultRichTextToolbar,
  ])
  await expect.poll(() => editable()?.textContent).toBe('word more')
  expect(editable()?.querySelector('a')?.outerHTML).toBe(
    '<a href="https://example.test/x">word</a>',
  )
  selectAll()
  button('Bold')?.click()
  await expect
    .poll(() => state.value)
    .toBe('<p><a href="https://example.test/x"><strong>word</strong></a><strong> more</strong></p>')
})

test('a control with new-tab links off has no switch and writes a plain link', async () => {
  const state = mountColors('<p>word</p>', defaultRichTextToolbar, { newTabLinks: false })
  await expect.poll(() => editable()?.textContent).toBe('word')
  selectAll()
  button('Link')?.click()
  await expect.poll(linkUrl).not.toBeNull()
  expect(newTab()).toBeNull()
  typeUrl('https://example.test/x')
  button('Apply')?.click()
  await expect.poll(() => state.value).toBe('<p><a href="https://example.test/x">word</a></p>')
})
