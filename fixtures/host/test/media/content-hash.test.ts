import { createHash } from 'node:crypto'
import { type MediaItem, safeFilename } from '@opulonjs/media/api'
import { expect, test } from 'vitest'
import { adminQuery } from '../../../../test/postgres/admin.ts'
import { files, useHost } from './helpers.ts'

const host = useHost()

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const get = async (id: string) => (await host.call<MediaItem>('GET', `/api/media/items/${id}`)).body
const listed = async (id: string) =>
  (
    await host.call<{ rows: Array<MediaItem> }>('GET', '/api/media/items?perPage=100')
  ).body.rows.find((row) => row.id === id)

test('an item carries the SHA-256 of its stored original, and a replace updates it', async () => {
  const uploaded = (await host.upload(files.png(30, 20), 'a.png', 'image/png')).body
  expect(uploaded).toMatchObject({ sha256: sha256(files.png(30, 20)) })
  expect(sha256((await host.call('GET', uploaded.url)).bytes)).toBe(uploaded.sha256)
  expect(await get(uploaded.id)).toEqual(uploaded)
  expect(await listed(uploaded.id)).toEqual(uploaded)

  const replaced = (await host.replace(uploaded.id, files.pdf(), 'a.pdf', 'application/pdf')).body
  expect(replaced).toMatchObject({ version: 2, sha256: sha256(files.pdf()) })
  expect(await get(uploaded.id)).toEqual(replaced)
  expect(await listed(uploaded.id)).toEqual(replaced)
})

test('an item stored before hashes existed answers null until its file is replaced', async () => {
  const { id } = (await host.upload(files.gif(4, 4), 'old.gif', 'image/gif')).body
  await adminQuery(host.db.url, `update media.item set sha256 = null where id = '${id}'`)
  expect(await get(id)).toMatchObject({ sha256: null })
  expect(await listed(id)).toMatchObject({ sha256: null })
  const replaced = await host.replace(id, files.gif(4, 4), 'old.gif', 'image/gif')
  expect(replaced.body).toMatchObject({ sha256: sha256(files.gif(4, 4)) })
})

test('safeFilename predicts the stored filename', async () => {
  const name = 'Žltý kôň (final).JPEG'
  const stored = (await host.upload(files.jpeg(5, 5), name, 'image/jpeg')).body
  expect(safeFilename(name, 'image/jpeg')).toBe(stored.filename)
  expect(stored.filename).toBe('zlty-kon-final.jpg')
})
