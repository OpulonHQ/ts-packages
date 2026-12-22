import { expect, test } from 'vitest'
import { useAdminLifetime } from '../admin-lifetime.ts'
import { useCmsHost } from './helpers.ts'

const admin = useAdminLifetime()
const host = admin.track(useCmsHost())

test('a host copy of the Collections screen replaces cms.collections and lists its items', async () => {
  const created = await host.call('POST', '/collections/posts/items', {
    body: { locales: {}, data: { title: { en: 'Listed by the host copy' } } },
  })
  expect(created.status).toBe(200)
  const text = admin.mount('/admin/cms/collections/posts', {
    fetch: host.fetch,
    overrides: { 'cms.collections': () => import('./overrides/CollectionsScreen.vue') },
  })
  await expect.poll(text).toContain('Host copy of the Collections screen')
  await expect.poll(text).toContain('Listed by the host copy')
})
