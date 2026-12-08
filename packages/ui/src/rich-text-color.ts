import { Mark } from '@tiptap/core'
import type { RichTextColorTool } from './fields.ts'

export const colorFormats: Record<
  RichTextColorTool['format'],
  {
    readonly tag: string
    readonly bare: boolean
    readonly paints: 'background-color' | 'color'
    readonly icon: string
  }
> = {
  highlight: { tag: 'mark', bare: true, paints: 'background-color', icon: 'i-lucide-highlighter' },
  textColor: { tag: 'span', bare: false, paints: 'color', icon: 'i-lucide-baseline' },
}

export const colorMark = (tool: RichTextColorTool) => {
  const { tag, bare, paints } = colorFormats[tool.format]
  const previews = new Map(tool.colors.map((color) => [color.name, color.preview]))
  return Mark.create({
    name: tool.format,
    addAttributes: () => ({
      color: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-color'),
        renderHTML: ({ color }) => (color ? { 'data-color': color } : {}),
      },
    }),
    parseHTML: () => [
      {
        tag,
        getAttrs: (element) => {
          const name = element.getAttribute('data-color')
          return (name === null ? bare : previews.has(name)) ? null : false
        },
      },
    ],
    renderHTML: ({ HTMLAttributes }) => [tag, HTMLAttributes, 0],
    addMarkView:
      () =>
      ({ mark }) => {
        const dom = document.createElement(tag)
        const color: unknown = mark.attrs.color
        if (typeof color === 'string') {
          dom.dataset.color = color
          const preview = previews.get(color)
          if (preview) dom.style.setProperty(paints, preview)
        }
        return { dom, contentDOM: dom }
      },
  })
}
