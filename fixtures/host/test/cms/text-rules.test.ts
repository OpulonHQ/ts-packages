import type { Item, RevisionList } from '@opulonjs/cms/api'
import { expect, test } from 'vitest'
import { page, section, useCmsHost } from './helpers.ts'
import { rulesServer } from './text-rules-host.ts'

const host = useCmsHost(rulesServer)

const create = (data: Record<string, unknown>, collection = 'topics') =>
  host.call<Item>('POST', `/collections/${collection}/items`, { body: { locales: {}, data } })
const created = async (data: Record<string, unknown>, collection?: string) => {
  const { status, body } = await create(data, collection)
  expect(status).toBe(200)
  return body.id
}
const save = (id: string, data: Record<string, unknown>) =>
  host.saveDraft<Item>(`/items/${id}`, { locales: {}, data })
const publish = (id: string) => host.publishDraft<Item>(`/items/${id}`)
const stored = async (id: string) => (await host.call<Item>('GET', `/items/${id}`)).body
const store = (id: string, data: Record<string, unknown>) =>
  host.query(`update cms.document set
    draft = jsonb_set(draft, '{data}', '${JSON.stringify(data)}'),
    published = jsonb_set(published, '{data}', '${JSON.stringify(data)}')
    where id = '${id}'`)

const badKey = {
  _tag: 'CmsInvalid',
  reason: 'pattern',
  message: 'Topics: "URL key": Use lowercase letters, digits and dashes.',
}
const taken = (value: string, where = '"URL key"') => ({
  status: 409,
  body: {
    _tag: 'CmsConflict',
    reason: 'value_taken',
    message: `Topics: ${where}: Another item already uses "${value}".`,
  },
})

test.each(['Visa', 'visa extension', 'visa-', 'x visa', 'visa\nVISA', '-'])(
  'a save whose value %j does not match the pattern as a whole is refused',
  async (key) => {
    const refused = await create({ key })
    expect(refused).toMatchObject({ status: 400, body: badKey })

    const id = await created({ name: 'Kept' })
    expect(await save(id, { key })).toMatchObject({ status: 400, body: badKey })
    expect((await stored(id)).draft.data).toEqual({ name: 'Kept' })
  },
)

test('a pattern is checked in sections, list items and the site settings, in every language', async () => {
  const rooms = (data: Record<string, unknown>) =>
    host.create(page({ en: `/rooms-${crypto.randomUUID()}` }, [section('rooms', data)]))
  const item = (code: string) => ({ id: crypto.randomUUID(), data: { code } })
  const rule = 'Use two capital letters, then digits.'

  // The regex is an alternation with the g flag: every save must still match the whole value.
  for (const code of ['AB', 'AB12', 'AB12'])
    expect((await rooms({ code: { en: code, it: code }, rooms: [item(code)] })).status).toBe(200)
  expect(await rooms({ code: { en: 'AB', it: 'ab' } })).toMatchObject({
    status: 400,
    body: { reason: 'pattern', message: `Section 1 (Rooms): "Code" in it: ${rule}` },
  })
  expect(await rooms({ rooms: [item('AB'), item('AB1x')] })).toMatchObject({
    status: 400,
    body: { reason: 'pattern', message: `Section 1 (Rooms): "Room list", item 2: "Code": ${rule}` },
  })
  expect(await host.saveDraft('/settings', { data: { code: 'ab' } })).toMatchObject({
    status: 400,
    body: { reason: 'pattern', message: `"Code": ${rule}` },
  })
})

test('a create or a save with a value another item holds is refused', async () => {
  await created({ key: 'divorce' })
  expect(await create({ key: 'divorce' })).toMatchObject(taken('divorce'))
  const id = await created({ key: 'custody' })
  expect(await save(id, { key: 'divorce' })).toMatchObject(taken('divorce'))
  expect((await stored(id)).draft.data).toEqual({ key: 'custody' })

  expect((await save(id, { key: 'custody', name: 'Custody' })).status).toBe(200)
  expect((await publish(id)).status).toBe(200)
  expect((await create({ key: 'divorce' }, 'services')).status).toBe(200)
})

test('a value stays taken while it is published, and is free once nothing holds it', async () => {
  const id = await created({ key: 'old-key' })
  await publish(id)
  expect((await save(id, { key: 'new-key' })).status).toBe(200)
  expect(await create({ key: 'old-key' })).toMatchObject(taken('old-key'))
  expect(await create({ key: 'new-key' })).toMatchObject(taken('new-key'))
  await publish(id)
  const next = await created({ key: 'old-key' })
  await host.call('DELETE', `/items/${next}`)
  await created({ key: 'old-key' })
})

test('restoring a revision and publishing check the rules again', async () => {
  const id = await created({ key: 'first' })
  await publish(id)
  await save(id, { key: 'second' })
  await publish(id)
  await created({ key: 'first' })
  const revisions = await host.call<RevisionList>('GET', `/items/${id}/revisions`)
  const oldest = revisions.body.rows.at(-1)!.id
  const { version } = await stored(id)
  expect(
    await host.call('POST', `/items/${id}/revisions/${oldest}/restore?version=${version}`),
  ).toMatchObject(taken('first'))

  await store(id, { key: 'first' })
  expect(await publish(id)).toMatchObject(taken('first'))
  await store(id, { key: 'First' })
  expect(await publish(id)).toMatchObject({ status: 400, body: badKey })
})

test('a localized value is unique per language, compared exactly, and empty values never collide', async () => {
  await created({ slogan: { en: 'Fast', it: 'Veloce' } })
  await created({ slogan: { en: 'Veloce', it: 'Fast' } })
  await created({ slogan: { en: 'fast' } })
  expect(await create({ slogan: { en: 'Slow', it: 'Veloce' } })).toMatchObject(
    taken('Veloce', '"Slogan" in it'),
  )
  for (const empty of [{}, { key: '' }, { key: null }, { slogan: { en: '', it: null } }]) {
    await created(empty)
    await publish(await created(empty))
  }
})

test('of parallel saves with one value exactly one wins', async () => {
  for (const round of [1, 2, 3, 4, 5]) {
    const key = `race-${round}`
    const ids = await Promise.all(['a', 'b', 'c'].map((name) => created({ name })))
    const saves = await Promise.all([
      create({ key }),
      create({ key }),
      ...ids.map((id) => save(id, { key })),
    ])
    expect(saves.map(({ status }) => status).sort()).toEqual([200, 409, 409, 409, 409])
  }
})

test('stored values that break a new rule stay readable and published until the next save', async () => {
  const id = await created({ key: 'fine' })
  await publish(id)
  await store(id, { key: 'Not Fine' })
  expect(await stored(id)).toMatchObject({
    status: 'published',
    draft: { data: { key: 'Not Fine' } },
  })
  const read = await host.call('GET', '/collections/topics?locale=en', { as: null })
  expect(JSON.stringify(read.body)).toContain('Not Fine')
  expect(await save(id, { key: 'Not Fine', name: 'Edited' })).toMatchObject({
    status: 400,
    body: badKey,
  })
})
