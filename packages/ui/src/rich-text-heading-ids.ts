import { Extension } from '@tiptap/core'
import { isHistoryTransaction } from '@tiptap/pm/history'
import { Plugin, type Transaction } from '@tiptap/pm/state'

const storable = /^[A-Za-z0-9_-]{1,64}$/
const newId = () => `h-${crypto.randomUUID().slice(0, 8)}`
const idOf = (attrs: Record<string, unknown>) =>
  typeof attrs.id === 'string' && attrs.id !== '' ? attrs.id : null

export const assignHeadingIds = (tr: Transaction, owners = new Map<number, string>()) => {
  const headings: { pos: number; id: string | null }[] = []
  tr.doc.descendants((node, pos) => {
    if (node.type.name === 'heading') headings.push({ pos, id: idOf(node.attrs) })
  })
  const kept = new Map<number, string>()
  const taken = new Set<string>()
  const claim = (pos: number, id: string | null | undefined) => {
    if (!id || kept.has(pos) || taken.has(id)) return
    kept.set(pos, id)
    taken.add(id)
  }
  const uses = new Map<string | null, number>()
  for (const { id } of headings) uses.set(id, (uses.get(id) ?? 0) + 1)
  for (const { pos, id } of headings) if (uses.get(id) === 1) claim(pos, id)
  for (const { pos } of headings) claim(pos, owners.get(pos))
  for (const { pos, id } of headings) claim(pos, id)
  for (const { pos, id } of headings) {
    claim(pos, newId())
    if (kept.get(pos) !== id) tr.setNodeAttribute(pos, 'id', kept.get(pos))
  }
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
          parseHTML: (element) => {
            const id = element.getAttribute('id')
            return id !== null && storable.test(id) ? id : null
          },
          renderHTML: ({ id }) => (id ? { id } : {}),
        },
      },
    },
  ],
  addProseMirrorPlugins: () => [
    new Plugin({
      appendTransaction: (transactions, oldState, state) => {
        if (!transactions.some((transaction) => transaction.docChanged)) return null
        // Undo and redo restore a state the editor already held. Tiptap's setContent is the
        // only command that sets preventUpdate: a value loaded from outside (open, discard,
        // language switch) is shown as stored.
        if (
          transactions.some(
            (transaction) =>
              isHistoryTransaction(transaction) ||
              transaction.getMeta('preventUpdate') !== undefined,
          )
        )
          return null
        const owners = new Map<number, string>()
        oldState.doc.descendants((node, pos) => {
          const id = node.type.name === 'heading' ? idOf(node.attrs) : null
          if (id === null) return
          let inside = pos + 1
          for (const transaction of transactions) inside = transaction.mapping.map(inside, 1)
          owners.set(inside - 1, id)
        })
        const tr = assignHeadingIds(state.tr, owners)
        return tr.docChanged ? tr : null
      },
    }),
  ],
})
