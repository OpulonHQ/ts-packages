import type { PagePreview } from '@opulonjs/cms/api'
import { expect, test } from 'vitest'
import { page, section, useCmsHost } from './helpers.ts'

const host = useCmsHost()

const createPage = async (title: string) =>
  (
    await host.create(
      page({ en: `/shared-${crypto.randomUUID()}` }, [section('hero', { title: { en: title } })]),
    )
  ).body

test("a share link opens its page's draft without a session, never cached or indexed", async () => {
  const { id } = await createPage('Shared draft')
  const link = await host.call<{ token: string; expiresAt: string }>(
    'POST',
    `/pages/${id}/share-link`,
  )
  expect(link.status).toBe(200)

  const shared = await host.call<PagePreview>(
    'GET',
    `/pages/${id}/preview?token=${link.body.token}`,
    { as: null },
  )
  expect(shared.status).toBe(200)
  expect(shared.body).toEqual((await host.call('GET', `/pages/${id}/preview`)).body)
  expect(shared.body.sections).toMatchObject([{ data: { title: 'Shared draft' } }])
  expect(shared.headers.get('cache-control')).toBe('private, no-store')
  expect(shared.headers.get('x-robots-tag')).toBe('noindex, nofollow')
  expect(shared.headers.has('cache-tag')).toBe(false)
})
