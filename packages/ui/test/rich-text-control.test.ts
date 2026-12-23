import { expect, onTestFinished, test, vi } from 'vitest'
import { createApp, defineComponent, h, reactive } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import FieldRichText from '../src/components/Field/RichText.vue'
import RichTextControl from '../src/components/RichTextControl.vue'
import {
  defaultRichTextToolbar,
  type RichTextButton,
  type RichTextColorTool,
  type RichTextImage,
  type RichTextTool,
} from '../src/fields.ts'
import { nuxtUiEn, nuxtUiIt, nuxtUiSk, UApp, uiPlugin } from '../src/index.ts'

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

const mountHeadings = (
  stored: string,
  headingIds = true,
  path?: string,
  locale: typeof nuxtUiEn | typeof nuxtUiSk | typeof nuxtUiIt = nuxtUiEn,
) => {
  const state = reactive<{ value: string | null }>({ value: stored })
  let control: { insert: (content: string) => void } | null = null
  const root = defineComponent(
    () => () =>
      h(
        UApp,
        { locale },
        {
          default: () =>
            h(RichTextControl, {
              ref: (instance: unknown) => (control = instance as typeof control),
              modelValue: state.value,
              'onUpdate:modelValue': (value: string | null | undefined) =>
                (state.value = value ?? null),
              headingIds,
              path,
            }),
        },
      ),
  )
  document.body.innerHTML = '<div id="rich-text-headings"></div>'
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: defineComponent(() => () => h('div')) }],
  })
  const app = createApp(root).use(uiPlugin).use(router)
  app.mount('#rich-text-headings')
  onTestFinished(() => app.unmount())
  return { state, insert: (content: string) => control?.insert(content) }
}
const select = (selector: string) => {
  const node = editable()?.querySelector(selector)
  if (!node) throw new Error(`the editor has no ${selector}`)
  editable()?.focus()
  document.getSelection()?.selectAllChildren(node)
  document.dispatchEvent(new Event('selectionchange'))
}

test('a heading keeps its id when its text changes, and a heading without one gets one', async () => {
  const { state, insert } = mountHeadings('<h2 id="fees">Fees</h2><h3>Old</h3><p>word</p>')
  await expect.poll(() => editable()?.textContent).toBe('FeesOldword')

  select('h2')
  insert('What it costs')
  await expect
    .poll(() => state.value)
    .toMatch(/^<h2 id="fees">What it costs<\/h2><h3 id="h-[0-9a-f]{8}">Old<\/h3><p>word<\/p>$/)
})

test('a new heading gets an id, and a second heading never repeats it', async () => {
  const { state } = mountHeadings('<p>word</p><h2 id="a">One</h2><h3 id="a">Two</h3>')
  await expect.poll(() => editable()?.textContent).toBe('wordOneTwo')

  selectAll()
  button('Heading 2')?.click()
  await expect.poll(() => state.value).toContain('<h2 id="a">One</h2>')
  const ids = [...(state.value ?? '').matchAll(/<h[23] id="([^"]+)">/g)].map((match) => match[1])
  expect(ids).toHaveLength(3)
  expect(new Set(ids).size).toBe(3)
})

test('the link dialog lists the headings of the text and links the selection to the chosen one', async () => {
  const { state } = mountHeadings('<p>word</p><h2 id="fees">Fees</h2><h3>Terms</h3>')
  await expect.poll(() => editable()?.textContent).toBe('wordFeesTerms')

  selectAll()
  button('Link')?.click()
  await expect.poll(() => button('Fees')).toBeDefined()
  button('Fees')?.click()
  await expect.poll(() => state.value).toContain('href="#fees"')
  expect(editable()?.querySelector('a')?.textContent).toBe('word')

  selectAll()
  button('Link')?.click()
  await expect.poll(() => button('Terms')).toBeDefined()
  button('Terms')?.click()
  await expect.poll(() => state.value).toMatch(/href="#(h-[0-9a-f]{8})".*<h3 id="\1">Terms<\/h3>/)
})

test('without headingIds the editor writes no heading id and offers no headings to link', async () => {
  const { state } = mountHeadings('<p>word</p><h2 id="fees">Fees</h2>', false)
  await expect.poll(() => editable()?.textContent).toBe('wordFees')

  selectAll()
  button('Link')?.click()
  await expect.poll(() => document.querySelector('input[type="url"]')).not.toBeNull()
  expect(button('Fees')).toBeUndefined()
  button('Bold')?.click()
  await expect.poll(() => state.value).toContain('<strong>word</strong>')
  expect(state.value).toContain('<h2>Fees</h2>')
})

type Commands = {
  setTextSelection: (at: number | { from: number; to: number }) => boolean
  insertContentAt: (at: number, html: string) => boolean
  toggleHeading: (attrs: { level: 2 | 3 }) => boolean
  undo: () => boolean
  keyboardShortcut: (keys: string) => boolean
  insertContent: (html: string) => boolean
}
const commands = () =>
  (document.querySelector('.tiptap') as unknown as { editor: { commands: Commands } }).editor
    .commands

test.each<[string, string, (run: () => Commands) => void, RegExp]>([
  [
    'a copy pasted above a heading gets a new id and the heading keeps its own',
    '<p>x</p><h2 id="fees">Fees</h2><p>y</p>',
    (run) => run().insertContentAt(3, '<h2 id="fees">Fees</h2>'),
    /^<p>x<\/p><h2 id="h-[0-9a-f]{8}">Fees<\/h2><h2 id="fees">Fees<\/h2><p>y<\/p>$/,
  ],
  [
    'headings changed to another level together keep their ids',
    '<h2 id="fees">Fees</h2><h2 id="terms">Terms</h2><p>y</p>',
    (run) => {
      run().setTextSelection({ from: 2, to: 9 })
      run().toggleHeading({ level: 3 })
    },
    /^<h3 id="fees">Fees<\/h3><h3 id="terms">Terms<\/h3><p>y<\/p>$/,
  ],
  [
    'two headings rewritten as one keep the id of the first',
    '<p>x</p><h2 id="fees">Fees</h2><h3 id="terms">Terms</h3><p>y</p>',
    (run) => {
      run().setTextSelection({ from: 4, to: 15 })
      run().keyboardShortcut('Backspace')
      run().insertContent('Updated Fees')
    },
    /^<p>x<\/p><h2 id="fees">Updated Fees<\/h2><p>y<\/p>$/,
  ],
  [
    'a pasted heading whose id Save would drop gets a new id',
    '<p>x</p><p>y</p>',
    (run) => run().insertContentAt(3, '<h2 id="h.fees:2026">Fees</h2>'),
    /^<p>x<\/p><h2 id="h-[0-9a-f]{8}">Fees<\/h2><p>y<\/p>$/,
  ],
])('%s', async (_, stored, act, expected) => {
  const { state } = mountHeadings(stored)
  await expect.poll(() => editable()?.textContent).toContain('y')
  act(commands)
  await expect.poll(() => state.value).toMatch(expected)
})

test('a value set from outside, as Discard does, is not rewritten with heading ids', async () => {
  const { state } = mountHeadings('<h2>Old</h2><p>word</p>')
  await expect.poll(() => editable()?.textContent).toBe('Oldword')
  selectAll()
  button('Bold')?.click()
  await expect.poll(() => state.value).toMatch(/^<h2 id="h-[0-9a-f]{8}">Old<\/h2>/)

  state.value = '<h2>Old</h2><p>word</p>'
  await expect.poll(() => editable()?.querySelector('strong')).toBeNull()
  expect(state.value).toBe('<h2>Old</h2><p>word</p>')
})

test('undo gives a heading back the id it had', async () => {
  const { state } = mountHeadings('<h2 id="fees">Fees</h2><p>y</p>')
  await expect.poll(() => editable()?.textContent).toBe('Feesy')
  select('h2')
  button('Heading 2')?.click()
  await expect.poll(() => state.value).toBe('<p>Fees</p><p>y</p>')
  button('Heading 2')?.click()
  await expect.poll(() => state.value).toMatch(/^<h2 id="h-[0-9a-f]{8}">Fees<\/h2><p>y<\/p>$/)
  commands().undo()
  await expect.poll(() => state.value).toBe('<h2 id="fees">Fees</h2><p>y</p>')
})

test('undoing the only edit of a text saved without heading ids gives back the saved value', async () => {
  const { state } = mountHeadings('<h2>Fees</h2><p>word</p>')
  await expect.poll(() => editable()?.textContent).toBe('Feesword')
  selectAll()
  button('Bold')?.click()
  await expect.poll(() => state.value).toMatch(/^<h2 id="h-[0-9a-f]{8}">Fees<\/h2>/)
  commands().undo()
  await expect.poll(() => state.value).toBe('<h2>Fees</h2><p>word</p>')
})

test('linking a new-tab link to a heading makes it an in-page link', async () => {
  const { state } = mountHeadings(
    '<p><a target="_blank" rel="noopener noreferrer" href="https://example.test/x">word</a></p><h2 id="fees">Fees</h2><p>y</p>',
  )
  await expect.poll(() => editable()?.textContent).toBe('wordFeesy')
  select('a')
  button('Link')?.click()
  await expect.poll(() => button('Fees')).toBeDefined()
  button('Fees')?.click()
  await expect.poll(() => state.value).toContain('<a href="#fees">word</a>')
})

const clipboard = () => {
  const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
  onTestFinished(() => writeText.mockRestore())
  return writeText
}
const announced = () => document.querySelector('[role="dialog"] [role="status"]')?.textContent

test('the link dialog copies the address of a heading at the path of its document, and the text stays as it is', async () => {
  const writeText = clipboard()
  const stored = '<p>word</p><h2 id="fees">Fees</h2><h3>Terms</h3>'
  const { state } = mountHeadings(stored, true, '/it/prices')
  await expect.poll(() => editable()?.textContent).toBe('wordFeesTerms')

  button('Link')?.click()
  await expect.poll(() => button('Copy the address of Fees')).toBeDefined()
  button('Copy the address of Fees')?.click()
  await expect.poll(() => writeText.mock.calls).toEqual([['/it/prices#fees']])
  await expect.poll(announced).toBe('Address copied: Fees')
  expect(button('Fees')).toBeDefined()
  expect(state.value).toBe(stored)
})

test('copying the address of a heading without an id gives it one, and only the anchor is copied without a path', async () => {
  const writeText = clipboard()
  const { state } = mountHeadings('<p>word</p><h2>Fees</h2>')
  await expect.poll(() => editable()?.textContent).toBe('wordFees')

  button('Link')?.click()
  await expect.poll(() => button('Copy the address of Fees')).toBeDefined()
  button('Copy the address of Fees')?.click()
  await expect.poll(() => writeText.mock.calls.length).toBe(1)
  const [address] = writeText.mock.calls[0]!
  expect(address).toMatch(/^#h-[0-9a-f]{8}$/)
  await expect.poll(() => state.value).toBe(`<p>word</p><h2 id="${address.slice(1)}">Fees</h2>`)
})

test('an address the clipboard refuses goes to the address field to be copied by hand', async () => {
  clipboard().mockRejectedValue(new Error('denied'))
  mountHeadings('<p>word</p><h2 id="fees">Fees</h2>', true, '/prices')
  await expect.poll(() => editable()?.textContent).toBe('wordFees')

  button('Link')?.click()
  await expect.poll(() => button('Copy the address of Fees')).toBeDefined()
  button('Copy the address of Fees')?.click()
  await expect.poll(() => linkUrl()?.value).toBe('/prices#fees')
  expect(announced()).toBe('Copying was not allowed. Copy the address from the field above.')
})

test.each([
  ['English', nuxtUiEn, 'Link', 'Copy the address of Fees'],
  ['Slovak', nuxtUiSk, 'Odkaz', 'Kopírovať adresu nadpisu: Fees'],
  ['Italian', nuxtUiIt, 'Link', 'Copia l’indirizzo del titolo: Fees'],
])('the copy button names its heading in %s', async (_, locale, link, name) => {
  mountHeadings('<p>word</p><h2 id="fees">Fees</h2>', true, '/prices', locale)
  await expect.poll(() => editable()?.textContent).toBe('wordFees')
  button(link)?.click()
  await expect.poll(() => button(name)).toBeDefined()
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

test.each([
  ['a heading', '<p>a</p><h2>Fees</h2>'],
  ['a list', '<p>a</p><ul><li><p>one</p></li></ul>'],
  ['a quote', '<p>a</p><blockquote><p>q</p></blockquote>'],
])('placing the cursor in a text that ends in %s leaves the value as stored', async (_, stored) => {
  const { state } = mountHeadings(stored)
  await expect.poll(() => editable()?.textContent).toContain('a')
  commands().setTextSelection(1)
  expect(state.value).toBe(stored)
})

const mountImages = (stored: string, resolve?: (id: string) => Promise<RichTextImage>) => {
  const state = reactive<{ value: string | null }>({ value: stored })
  let insertImage: (id: string) => void = () => {}
  const root = defineComponent(
    () => () =>
      h(UApp, null, {
        default: () =>
          h(
            RichTextControl,
            {
              modelValue: state.value,
              'onUpdate:modelValue': (value: string | null | undefined) =>
                (state.value = value ?? null),
              toolbar: ['bold', 'image'],
              resolveImage: resolve ?? ((id) => Promise.resolve({ src: `/${id}.png`, alt: id })),
            },
            {
              image: ({ insert }: { insert: (id: string) => void }) => {
                insertImage = insert
                return []
              },
            },
          ),
      }),
  )
  document.body.innerHTML = '<div id="rich-text-images"></div>'
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: defineComponent(() => () => h('div')) }],
  })
  const app = createApp(root).use(uiPlugin).use(router)
  app.mount('#rich-text-images')
  onTestFinished(() => app.unmount())
  return { state, insert: (id: string) => insertImage(id) }
}
const typing = () =>
  (
    document.querySelector('.tiptap') as unknown as {
      editor: { view: { dispatch: (tr: unknown) => void; state: { tr: Typing } } }
    }
  ).editor.view
interface Typing {
  insertText: (text: string) => unknown
}

test.each([
  ['in the middle of a paragraph', '<p>ab</p>', 2, '<p>a</p><img data-media="m"><p>Xb</p>'],
  ['at the end of the text', '<p>ab</p>', 3, '<p>ab</p><img data-media="m"><p>X</p>'],
  ['in an empty paragraph', '<p>ab</p><p></p>', 5, '<p>ab</p><img data-media="m"><p>X</p>'],
  ['at the start of the text', '<p>ab</p>', 1, '<img data-media="m"><p>Xab</p>'],
  ['before a paragraph', '<p>ab</p><p></p><p>c</p>', 5, '<p>ab</p><img data-media="m"><p>Xc</p>'],
  [
    'in an empty paragraph before an image',
    '<p>ab</p><p></p><img data-media="k">',
    5,
    '<p>ab</p><img data-media="m"><p>X</p><img data-media="k">',
  ],
  [
    'at the end of a paragraph before an image',
    '<p>ab</p><img data-media="k"><p>c</p>',
    3,
    '<p>ab</p><img data-media="m"><p>X</p><img data-media="k"><p>c</p>',
  ],
])('an image inserted %s stays when the editor types on', async (_, stored, at, expected) => {
  const { state, insert } = mountImages(stored)
  await expect.poll(() => editable()?.textContent).toContain('ab')
  commands().setTextSelection(at)
  insert('m')
  await expect.poll(() => editable()?.querySelector('img[src="/m.png"]')).not.toBeNull()
  const view = typing()
  view.dispatch(view.state.tr.insertText('X'))
  await expect.poll(() => state.value).toBe(expected)
})

test('an image inserted while another is selected goes after it, as when a text opens with an image', async () => {
  const { state, insert } = mountImages('<img data-media="k"><p>ab</p>')
  await expect.poll(() => editable()?.textContent).toBe('ab')
  insert('m')
  await expect.poll(() => editable()?.querySelector('img[src="/m.png"]')).not.toBeNull()
  const view = typing()
  view.dispatch(view.state.tr.insertText('X'))
  await expect.poll(() => state.value).toBe('<img data-media="k"><img data-media="m"><p>Xab</p>')
})

test('an image that cannot be looked up is announced as an image and keeps its reference', async () => {
  const stored = '<p>a</p><img data-media="gone"><p>b</p>'
  const { state } = mountImages(stored, () => Promise.reject(new Error('not found')))
  await expect.poll(() => editable()?.querySelector('img')?.alt).toBe('Image')
  expect(editable()?.querySelector('img')?.hasAttribute('src')).toBe(false)
  expect(state.value).toBe(stored)
})

test('the link dialog offers what the caller puts in its link-target slot, and only Apply stores a picked address', async () => {
  const state = reactive<{ value: string | null }>({ value: '<p>word</p>' })
  document.body.innerHTML = '<div id="rich-text-target"></div>'
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: defineComponent(() => () => h('div')) }],
  })
  const root = defineComponent(
    () => () =>
      h(UApp, null, {
        default: () =>
          h(
            FieldRichText,
            {
              name: 'body',
              label: 'Body',
              modelValue: state.value,
              'onUpdate:modelValue': (value: string | null | undefined) =>
                (state.value = value ?? null),
            },
            {
              'link-target': ({ pick }: { pick: (href: string) => void }) =>
                h('button', { type: 'button', onClick: () => pick('/prices#fees') }, 'Prices'),
            },
          ),
      }),
  )
  const app = createApp(root).use(uiPlugin).use(router)
  app.mount('#rich-text-target')
  onTestFinished(() => app.unmount())
  await expect.poll(() => editable()?.textContent).toBe('word')

  selectAll()
  button('Link')?.click()
  await expect.poll(() => button('Prices')).toBeDefined()
  button('Prices')?.click()
  await expect.poll(() => linkUrl()?.value).toBe('/prices#fees')
  expect(state.value).toBe('<p>word</p>')
  button('Apply')?.click()
  await expect.poll(() => state.value).toBe('<p><a href="/prices#fees">word</a></p>')
})
