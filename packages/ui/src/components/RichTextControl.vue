<script setup lang="ts">
/**
 * Bare rich text editor (toolbar + content, no form field), shared by cms and emails. Prefer
 * `Field/RichText` in forms. The model is HTML; an empty editor is `null`. The format is
 * restricted to the toolbar's marks and nodes (no code blocks or mentions); the server still
 * sanitizes what it stores. The `image` tool needs `resolveImage` and the `image` slot, where
 * the caller renders its picker: `button` holds the toolbar button's props, `insert` takes the
 * picked id, `focus` puts the focus back at the cursor. The `link-target` slot adds to the link
 * dialog: `pick` puts an address in its address field, which Apply stores.
 */
import type { EditorCustomHandlers, EditorSlots, EditorToolbarItem } from '@nuxt/ui'
import UButton from '@nuxt/ui/components/Button.vue'
import { useFormField } from '@nuxt/ui/composables'
import UEditor from '@nuxt/ui/components/Editor.vue'
import UEditorToolbar from '@nuxt/ui/components/EditorToolbar.vue'
import UInput from '@nuxt/ui/components/Input.vue'
import UPopover from '@nuxt/ui/components/Popover.vue'
import USwitch from '@nuxt/ui/components/Switch.vue'
import Highlight from '@tiptap/extension-highlight'
import { NodeSelection, Selection, TextSelection } from '@tiptap/pm/state'
import { computed, ref, useId, useTemplateRef, watch } from 'vue'
import {
  defaultRichTextToolbar,
  type RichTextButton,
  type RichTextImage,
  type RichTextTool,
} from '../fields.ts'
import { colorFormats, colorMark } from '../rich-text-color.ts'
import { imageNode } from '../rich-text-image.ts'
import { assignHeadingIds, HeadingIds } from '../rich-text-heading-ids.ts'
import { useKitText } from '../text.ts'

type Editor = Parameters<NonNullable<EditorSlots['default']>>[0]['editor']

const model = defineModel<string | null>()
const props = withDefaults(
  defineProps<{
    toolbar?: ReadonlyArray<RichTextTool> | undefined
    disabled?: boolean
    /** The editable area's accessible name: a field's label cannot point at it. */
    label?: string
    /**
     * Headings keep a stable `id`, and the link dialog offers them as `#id` targets. Turn it on
     * only where the stored HTML keeps `id` on h2/h3, as the cms sanitizer does.
     */
    headingIds?: boolean
    /** The public path of the document the text belongs to: a copied heading address starts with it. */
    path?: string | undefined
    /** Offers "Open in new tab" in the link popover; turn it off where the stored HTML drops it. */
    newTabLinks?: boolean
    /** Looks up the image to show for an id the model holds. */
    resolveImage?: ((id: string) => Promise<RichTextImage>) | undefined
  }>(),
  {
    toolbar: () => defaultRichTextToolbar,
    disabled: false,
    headingIds: false,
    newTabLinks: true,
  },
)
const text = useKitText()

const editorRef = useTemplateRef<{ editor: Editor | undefined }>('editor')
watch([() => props.disabled, () => editorRef.value?.editor], ([disabled, editor]) => {
  if (!editor) return
  editor.setEditable(!disabled)
  editor.view.dom.setAttribute('aria-disabled', String(disabled))
})
// Nuxt UI's own inputs take their description (hint, help, error) from the form field around
// them; UEditor does not, so the editable area gets the field's ids here, and its name from
// `label` (a <label for> cannot name a contenteditable element).
const field = useFormField()
watch(
  [() => editorRef.value?.editor, () => field.ariaAttrs.value, () => props.label],
  ([editor, aria, label]) => {
    if (!editor) return
    const dom = editor.view.dom
    const describedBy = aria?.['aria-describedby']
    if (describedBy) dom.setAttribute('aria-describedby', describedBy)
    else dom.removeAttribute('aria-describedby')
    if (label) dom.setAttribute('aria-label', label)
    else dom.removeAttribute('aria-label')
  },
)
defineExpose({
  /** Inserts HTML or text at the cursor, e.g. a `{{placeholder}}` token. */
  insert: (content: string) => {
    editorRef.value?.editor?.chain().focus().insertContent(content).run()
  },
})

const html = computed({
  get: () => model.value ?? '',
  set: (value: string) => (model.value = value === '' || value === '<p></p>' ? null : value),
})

const toItem = (button: RichTextButton): EditorToolbarItem => {
  switch (button) {
    case 'bold':
      return { kind: 'mark', mark: 'bold', icon: 'i-lucide-bold' }
    case 'italic':
      return { kind: 'mark', mark: 'italic', icon: 'i-lucide-italic' }
    case 'underline':
      return { kind: 'mark', mark: 'underline', icon: 'i-lucide-underline' }
    case 'strike':
      return { kind: 'mark', mark: 'strike', icon: 'i-lucide-strikethrough' }
    case 'highlight':
      return { kind: 'highlight', icon: 'i-lucide-highlighter' }
    case 'h2':
      return { kind: 'heading', level: 2, icon: 'i-lucide-heading-2' }
    case 'h3':
      return { kind: 'heading', level: 3, icon: 'i-lucide-heading-3' }
    case 'bulletList':
      return { kind: 'bulletList', icon: 'i-lucide-list' }
    case 'orderedList':
      return { kind: 'orderedList', icon: 'i-lucide-list-ordered' }
    case 'blockquote':
      return { kind: 'blockquote', icon: 'i-lucide-text-quote' }
    case 'undo':
      return { kind: 'undo', icon: 'i-lucide-undo-2' }
    case 'redo':
      return { kind: 'redo', icon: 'i-lucide-redo-2' }
    case 'link':
      return { slot: 'link', icon: 'i-lucide-link' }
    case 'image':
      return { slot: 'image', icon: 'i-lucide-image' }
  }
}
const colorTools = computed(() => props.toolbar.filter((tool) => typeof tool !== 'string'))
const items = computed(() =>
  props.toolbar.map((tool): EditorToolbarItem =>
    typeof tool === 'string'
      ? { ...toItem(tool), 'aria-label': text.value.tools[tool] }
      : { slot: tool.format, icon: colorFormats[tool.format].icon },
  ),
)
const extensions = computed(() => [
  ...(props.headingIds ? [HeadingIds] : []),
  ...colorTools.value.map(colorMark),
  ...(props.toolbar.includes('highlight') &&
  !colorTools.value.some((tool) => tool.format === 'highlight')
    ? [Highlight]
    : []),
  ...(props.resolveImage && props.toolbar.includes('image')
    ? [imageNode(props.resolveImage, () => text.value.tools.image)]
    : []),
])
const imageButton = () =>
  ({
    size: 'sm',
    color: 'neutral',
    variant: editorRef.value?.editor?.isActive('image') ? 'soft' : 'ghost',
    icon: 'i-lucide-image',
    'aria-label': text.value.tools.image,
    disabled: props.disabled,
  }) as const
function insertImage(id: string) {
  const editor = editorRef.value?.editor
  if (!editor) return
  const { selection } = editor.state
  const at = selection instanceof NodeSelection ? selection.to : selection
  editor
    .chain()
    .focus()
    .insertContentAt(at, { type: 'image', attrs: { media: id } })
    .command(({ tr, state }) => {
      if (tr.selection instanceof TextSelection) return true
      const { to } = tr.selection
      const after = tr.doc.resolve(to)
      const next = after.nodeAfter && Selection.findFrom(after, 1)
      if (next instanceof TextSelection) tr.setSelection(next)
      else
        tr.insert(to, state.schema.nodes.paragraph!.create()).setSelection(
          TextSelection.create(tr.doc, to + 1),
        )
      return true
    })
    .run()
}
const focusEditor = () => editorRef.value?.editor?.commands.focus()
const colorOpen = ref<string | null>(null)
const isColor = (format: string, color?: string) =>
  editorRef.value?.editor?.isActive(format, color === undefined ? {} : { color }) ?? false
function setColor(format: string, color: string | null) {
  const chain = editorRef.value?.editor?.chain().focus()
  ;(color === null ? chain?.unsetMark(format) : chain?.setMark(format, { color }))?.run()
  colorOpen.value = null
}
const handlers = {
  highlight: {
    canExecute: (editor) => editor.can().toggleMark('highlight'),
    execute: (editor) => editor.chain().focus().toggleMark('highlight'),
    isActive: (editor) => editor.isActive('highlight'),
  },
} satisfies EditorCustomHandlers

const linkOpen = ref(false)
const linkUrl = ref('')
const linkNewTab = ref(false)
const linkNewTabId = useId()
const linkNotice = ref('')
function openLink(editor: Editor) {
  const { href, target } = editor.getAttributes('link')
  linkUrl.value = String(href ?? '')
  linkNewTab.value = target === '_blank'
  linkNotice.value = ''
}
function applyLink(editor: Editor) {
  const href = linkUrl.value.trim()
  const chain = editor.chain().focus().extendMarkRange('link')
  const target = linkNewTab.value
    ? { target: '_blank', rel: 'noopener noreferrer' }
    : { target: null, rel: null }
  ;(href === '' ? chain.unsetLink() : chain.setLink({ href, ...target })).run()
  linkOpen.value = false
}
const headings = (editor: Editor) => {
  const found: { pos: number; text: string }[] = []
  if (props.headingIds)
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'heading' && node.textContent.trim() !== '')
        found.push({ pos, text: node.textContent })
    })
  return found
}
function linkHeading(editor: Editor, pos: number) {
  editor
    .chain()
    .focus()
    .extendMarkRange('link')
    .command(({ tr, commands }) => {
      assignHeadingIds(tr)
      return commands.setLink({
        href: `#${String(tr.doc.nodeAt(pos)?.attrs.id)}`,
        target: null,
        rel: null,
      })
    })
    .run()
  linkOpen.value = false
}
async function copyHeading(editor: Editor, heading: { pos: number; text: string }) {
  const id = (): unknown => editor.state.doc.nodeAt(heading.pos)?.attrs.id
  if (!id()) editor.view.dispatch(assignHeadingIds(editor.state.tr))
  const address = `${props.path ?? ''}#${String(id())}`
  linkNotice.value = ''
  try {
    await navigator.clipboard.writeText(address)
    linkNotice.value = text.value.linkCopied(heading.text)
  } catch {
    linkUrl.value = address
    linkNotice.value = text.value.linkCopyRefused
  }
}
function removeLink(editor: Editor) {
  editor.chain().focus().extendMarkRange('link').unsetLink().run()
  linkOpen.value = false
}
</script>

<template>
  <UEditor
    ref="editor"
    v-slot="{ editor }"
    v-model="html"
    content-type="html"
    :editable="!disabled"
    :starter-kit="{
      heading: { levels: [2, 3] },
      codeBlock: false,
      trailingNode: false,
      link: { HTMLAttributes: { target: null, rel: null } },
    }"
    :image="false"
    :mention="false"
    :extensions="extensions"
    :handlers="handlers"
    class="relative w-full rounded-md bg-default after:pointer-events-none after:absolute after:inset-0 after:z-20 after:rounded-md after:ring after:ring-inset after:ring-accented focus-within:after:ring-2 focus-within:after:ring-primary"
    :class="disabled ? 'cursor-not-allowed opacity-75' : ''"
    :ui="{
      content: 'min-h-24 px-3 py-2 [&_img]:min-h-12 [&_img]:min-w-12 [&_img]:bg-elevated',
    }"
  >
    <UEditorToolbar
      :editor="editor"
      :items="items"
      :ui="{ group: 'flex-wrap' }"
      class="sticky -top-4 z-10 sm:-top-6 rounded-t-md border-b border-default bg-default px-1.5 py-1"
    >
      <template #link>
        <UPopover v-model:open="linkOpen">
          <UButton
            size="sm"
            color="neutral"
            :variant="editor.isActive('link') ? 'soft' : 'ghost'"
            icon="i-lucide-link"
            :aria-label="text.tools.link"
            :disabled="disabled"
            @click="openLink(editor)"
          />
          <template #content>
            <div
              class="max-h-(--reka-popover-content-available-height) max-w-(--reka-popover-content-available-width) space-y-2 overflow-y-auto p-3"
              :class="$slots['link-target'] ? 'w-80' : 'w-64'"
            >
              <UInput
                v-model="linkUrl"
                size="sm"
                type="url"
                placeholder="https://"
                :aria-label="text.link"
                class="w-full"
                @keydown.enter.prevent="applyLink(editor)"
              />
              <USwitch
                v-if="newTabLinks"
                :id="linkNewTabId"
                v-model="linkNewTab"
                size="sm"
                :label="text.linkNewTab"
              />
              <div class="flex justify-end gap-1">
                <UButton
                  size="xs"
                  color="neutral"
                  variant="ghost"
                  :label="text.linkRemove"
                  @click="removeLink(editor)"
                />
                <UButton size="xs" :label="text.linkApply" @click="applyLink(editor)" />
              </div>
              <p role="status" class="text-xs text-muted empty:sr-only">{{ linkNotice }}</p>
              <slot name="link-target" :pick="(href: string) => (linkUrl = href)" />
              <div
                v-if="headings(editor).length > 0"
                role="group"
                :aria-label="text.linkHeadings"
                class="flex max-h-48 flex-col gap-1 overflow-y-auto border-t border-default pt-2"
              >
                <p class="text-xs text-muted">{{ text.linkHeadings }}</p>
                <div
                  v-for="heading in headings(editor)"
                  :key="heading.pos"
                  class="flex items-center gap-1"
                >
                  <UButton
                    size="xs"
                    color="neutral"
                    variant="ghost"
                    icon="i-lucide-heading"
                    :label="heading.text"
                    class="min-w-0 flex-1 justify-start text-left"
                    @click="linkHeading(editor, heading.pos)"
                  />
                  <UButton
                    size="xs"
                    color="neutral"
                    variant="ghost"
                    icon="i-lucide-copy"
                    :aria-label="text.linkCopyHeading(heading.text)"
                    @click="copyHeading(editor, heading)"
                  />
                </div>
              </div>
            </div>
          </template>
        </UPopover>
      </template>
      <template #image>
        <slot name="image" :insert="insertImage" :focus="focusEditor" :button="imageButton()" />
      </template>
      <template v-for="tool in colorTools" :key="tool.format" #[tool.format]>
        <UPopover
          :open="colorOpen === tool.format"
          @update:open="colorOpen = $event ? tool.format : null"
        >
          <UButton
            size="sm"
            color="neutral"
            :variant="isColor(tool.format) ? 'soft' : 'ghost'"
            :icon="colorFormats[tool.format].icon"
            :aria-label="text.tools[tool.format]"
            :disabled="disabled"
          />
          <template #content>
            <div class="flex w-48 flex-col gap-1 p-2">
              <UButton
                v-for="color in tool.colors"
                :key="color.name"
                size="sm"
                color="neutral"
                :variant="isColor(tool.format, color.name) ? 'soft' : 'ghost'"
                :label="color.label"
                :aria-pressed="isColor(tool.format, color.name)"
                @click="setColor(tool.format, color.name)"
              >
                <template #leading>
                  <span
                    class="size-4 shrink-0 rounded-full ring ring-default"
                    :style="{ backgroundColor: color.preview }"
                  />
                </template>
              </UButton>
              <UButton
                size="sm"
                color="neutral"
                variant="ghost"
                icon="i-lucide-eraser"
                :label="text.colorRemove"
                @click="setColor(tool.format, null)"
              />
            </div>
          </template>
        </UPopover>
      </template>
    </UEditorToolbar>
  </UEditor>
</template>
