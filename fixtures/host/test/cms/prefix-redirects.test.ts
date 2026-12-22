import type { Redirect, ResolveResult } from '@opulonjs/cms/api'
import { beforeEach, expect, test } from 'vitest'
import { useCmsHost } from './helpers.ts'

const host = useCmsHost()
beforeEach(() => host.query('delete from cms.redirect'))

const create = (from: string, to: string, more: { locale?: string; status?: number } = {}) =>
  host.call<Redirect>('POST', '/redirects', {
    body: { locale: 'en', status: 301, from, to, ...more },
  })
const resolve = async (path: string) =>
  (
    await host.call<ResolveResult>('GET', `/resolve?path=${encodeURIComponent(path)}`, {
      as: null,
    })
  ).body

test('a source ending in /* redirects every path below that prefix to one page', async () => {
  const made = await create('/testimonials/*', '/reviews')
  expect(made.status).toBe(200)
  expect(made.body).toMatchObject({ from: '/testimonials/*', to: '/reviews', status: 301 })

  const reviews = { kind: 'redirect', locale: 'en', to: '/reviews', status: 301 }
  expect(await resolve('/testimonials/jane')).toEqual(reviews)
  expect(await resolve('/testimonials/tag/visa')).toEqual(reviews)
  for (const outside of ['/testimonials', '/testimonials-old', '/testimonials-old/jane'])
    expect(await resolve(outside), outside).toEqual({ kind: 'not_found', locale: 'en' })
})
