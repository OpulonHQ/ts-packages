import { Node } from '@tiptap/core'
import type { RichTextImage } from './fields.ts'

export const imageNode = (
  resolve: (id: string) => Promise<RichTextImage>,
  fallbackAlt: () => string,
) =>
  Node.create({
    name: 'image',
    group: 'block',
    atom: true,
    addAttributes: () => ({
      media: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-media'),
        renderHTML: ({ media }) => ({ 'data-media': media }),
      },
    }),
    parseHTML: () => [{ tag: 'img[data-media]' }],
    renderHTML: ({ HTMLAttributes }) => ['img', HTMLAttributes],
    addNodeView:
      () =>
      ({ node }) => {
        const dom = document.createElement('img')
        void resolve(String(node.attrs.media)).then(
          ({ src, alt }) => Object.assign(dom, { src, alt }),
          () => (dom.alt = fallbackAlt()),
        )
        return { dom }
      },
  })
