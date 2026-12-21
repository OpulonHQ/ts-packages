import { Extension } from '@tiptap/core'
import { Plugin, type Transaction } from '@tiptap/pm/state'

const newId = () => `h-${crypto.randomUUID().slice(0, 8)}`

export const assignHeadingIds = (tr: Transaction) => {
  const seen = new Set<string>()
  tr.doc.descendants((node, pos) => {
    if (node.type.name !== 'heading') return
    const id: unknown = node.attrs.id
    const kept = typeof id === 'string' && id !== '' && !seen.has(id) ? id : newId()
    seen.add(kept)
    if (kept !== id) tr.setNodeAttribute(pos, 'id', kept)
  })
  return tr
}

export const HeadingIds = Extension.create({
  name: 'headingIds',
  addGlobalAttributes: () => [
    {
      types: ['heading'],
      attributes: {
        id: {
          default: null,
          parseHTML: (element) => element.getAttribute('id'),
          renderHTML: ({ id }) => (id ? { id } : {}),
        },
      },
    },
  ],
  addProseMirrorPlugins: () => [
    new Plugin({
      appendTransaction: (transactions, _, state) => {
        if (!transactions.some((transaction) => transaction.docChanged)) return null
        const tr = assignHeadingIds(state.tr)
        return tr.docChanged ? tr : null
      },
    }),
  ],
})
