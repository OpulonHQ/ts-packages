import signedIn from './signed-in.mjs'

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkM+M/HgADAgF/ZLw3XQAAAABJRU5ErkJggg==',
  'base64',
)

export default async (ctx) => {
  const { page, base, shot, check } = ctx
  await signedIn(ctx)
  page.setDefaultTimeout(5_000)
  const run = Date.now().toString(36)
  const create = async (path, data) => {
    const response = await page.request.post(`${base}/api/cms${path}`, { data, headers: { Origin: base } })
    check(response.status() === 200, `POST /api/cms${path} ${response.status()}`)
    return (await response.json()).id
  }
  const item = await create('/collections/posts/items', { locales: {}, data: { title: { en: `Leave ${run}` } } })
  const pageId = await create('/pages', {
    locales: { en: { path: `/leave-${run}`, available: true, seo: { title: `Leave ${run}`, description: '', image: null, noindex: false } } },
    sections: [{ id: crypto.randomUUID(), type: 'hero', data: { title: { en: 'Hero' } } }],
  })

  const holdUpload = async (answer) => {
    const arrived = Promise.withResolvers()
    const gate = Promise.withResolvers()
    await page.route('**/api/media/items', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback()
      arrived.resolve()
      await gate.promise
      await answer(route).catch(() => {})
    })
    return { arrived: arrived.promise, release: gate.resolve }
  }
  const question = page.getByRole('dialog', { name: 'Discard unsaved changes?' })
  const picker = page.getByRole('dialog', { name: 'Choose media' })
  const mediaLink = page.getByRole('link', { name: 'Media', exact: true }).first()
  const library = page.getByRole('table', { name: 'Media library' })
  const leavesUnasked = async (when) => {
    await mediaLink.click()
    await library.waitFor()
    check((await question.count()) === 0, `${when}: Media opens without a question`)
  }
  const start = async (open, name, answer) => {
    const upload = await holdUpload(answer)
    await open.click()
    await picker.getByLabel('Upload', { exact: true }).setInputFiles({ name, mimeType: 'image/png', buffer: png })
    await upload.arrived
    await picker.getByRole('button', { name: 'Close' }).click()
    await picker.waitFor({ state: 'hidden' })
    return upload
  }
  const group = (label) => page.getByRole('group', { name: label, exact: true }).first()
  const hosts = [
    { name: 'item field', path: `/items/${item}`, open: () => group('Cover').getByRole('button', { name: 'Choose media' }) },
    { name: 'page section', path: `/pages/${pageId}`, open: () => group('Image').getByRole('button', { name: 'Choose media' }) },
    { name: 'rich text image', path: `/items/${item}`, open: () => page.getByRole('button', { name: 'Image', exact: true }).first() },
  ]

  for (const host of hosts) {
    const visit = async () => {
      await page.goto(`${base}/admin/cms${host.path}`)
      await host.open().waitFor()
    }
    const file = `leave-${host.name.replaceAll(' ', '-')}-${run}.png`

    await visit()
    await host.open().click()
    await picker.getByRole('button', { name: 'Close' }).click()
    await picker.waitFor({ state: 'hidden' })
    await leavesUnasked(`${host.name}, picker opened and closed`)

    await visit()
    const upload = await start(host.open(), file, (route) => route.continue())
    const closing = page.waitForEvent('dialog')
    await page.close({ runBeforeUnload: true })
    const native = await closing
    check(native.type() === 'beforeunload', `${host.name}, upload running: closing the tab asks`)
    await native.dismiss()
    await mediaLink.click()
    await question.waitFor()
    await shot(`${host.name.replaceAll(' ', '-')}-asks`)
    await question.getByRole('button', { name: 'Keep editing' }).click()
    await question.waitFor({ state: 'hidden' })
    check(page.url().endsWith(host.path), `${host.name}, upload running: Keep editing stays on ${host.path}`)

    const answered = page.waitForResponse((r) => r.url().endsWith('/api/media/items') && r.request().method() === 'POST')
    upload.release()
    check((await answered).status() === 200, `${host.name}: the upload finishes after Keep editing`)
    await page.getByRole('button', { name: 'Save draft', exact: true }).click()
    await page.getByText('Draft saved.', { exact: true }).waitFor()
    await page.unrouteAll({ behavior: 'wait' })
    await leavesUnasked(`${host.name}, picked and saved`)
  }

  const cover = hosts[1]
  await page.goto(`${base}/admin/cms${cover.path}`)
  const change = group('Image').getByRole('button', { name: 'Change' })
  await change.waitFor()
  const failing = await start(change, `leave-fails-${run}.png`, (route) => route.fulfill({ status: 500, json: {} }))
  failing.release()
  await group('Image').getByRole('alert').waitFor()
  await page.unrouteAll({ behavior: 'wait' })
  await leavesUnasked('failed upload')

  await page.goto(`${base}/admin/cms${cover.path}`)
  await change.waitFor()
  await page.getByRole('textbox', { name: 'Title', exact: true }).first().fill(`Unsaved ${run}`)
  const both = await start(change, `leave-both-${run}.png`, (route) => route.continue())
  await mediaLink.click()
  await question.waitFor()
  check((await question.count()) === 1, 'unsaved title and a running upload: one question')
  await question.getByRole('button', { name: 'Discard changes' }).click()
  await library.waitFor()
  check((await question.count()) === 0, 'Discard changes leaves at once, no second question')
  both.release()
  await page.unrouteAll({ behavior: 'wait' })
}
