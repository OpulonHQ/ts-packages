import { crc32, deflateSync } from 'node:zlib'
import signedIn from './signed-in.mjs'

const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data])
  const out = Buffer.alloc(body.length + 8)
  out.writeUInt32BE(data.length, 0)
  body.copy(out, 4)
  out.writeUInt32BE(crc32(body), body.length + 4)
  return out
}
const png = (width, height, [r, g, b]) => {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 2, 0, 0, 0], 8)
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, Buffer.from([r, g, b]))])
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(Array(height).fill(row)))),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

export default async (ctx) => {
  const { page, base, shot, check } = ctx
  await signedIn(ctx)
  page.setDefaultTimeout(10_000)
  const run = Date.now().toString(36)
  const headers = { Origin: base }
  const call = async (method, path, options = {}) => {
    const response = await page.request.fetch(`${base}/api${path}`, { method, headers, ...options })
    check(response.status() === 200, `${method} /api${path} ${response.status()}`)
    return response
  }
  const api = async (method, path, data) => (await call(method, `/cms${path}`, { data })).json()
  const file = (name, colour, width = 800) => ({
    multipart: { file: { name, mimeType: 'image/png', buffer: png(width, width / 2, colour) } },
  })
  const filename = `lake-${run}.png`
  const media = (await (await call('POST', '/media/items', file(filename, [15, 118, 110]))).json()).id
  await call('PATCH', `/media/items/${media}`, { data: { alt: { en: `A "wide" lake ${run}` }, caption: {} } })

  const path = `/images-${run}`
  const created = await api('POST', '/pages', {
    locales: { en: { path, available: true, seo: { title: `Images ${run}`, description: '', image: null, noindex: false } } },
    sections: [{ id: crypto.randomUUID(), type: 'rich_text', data: { body: { en: '<p>Before</p><p>After</p>' } } }],
  })
  const stored = async () => (await api('GET', `/pages/${created.id}`)).draft.sections[0].data.body.en
  const resolve = async () => {
    const response = await fetch(`${base}/api/cms/resolve?path=${encodeURIComponent(path)}`)
    return { body: (await response.json()).sections[0].data.body, tags: response.headers.get('cache-tag') ?? '' }
  }

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${base}/admin/cms/pages/${created.id}`)
  const text = page.locator('.ProseMirror[aria-label="Text"]').first()
  await text.waitFor()
  const frame = page.locator('iframe[title="Live preview of the page"]').contentFrame()
  await frame.getByText('Before').waitFor()
  await text.getByText('Before').click()
  await page.keyboard.press('End')
  const toolbar = text.locator('xpath=ancestor::*[.//button[@aria-label="Image"]][1]')
  await toolbar.getByRole('button', { name: 'Image', exact: true }).click()
  const picker = page.getByRole('dialog')
  await picker.getByRole('cell', { name: filename }).waitFor()
  await shot('picker')
  await picker.getByRole('cell', { name: filename }).click()

  const loaded = (locator) => locator.evaluate(async (img) => (await img.decode(), img.naturalWidth))
  const placed = text.locator('img')
  await placed.waitFor()
  check((await loaded(placed)) === 800, 'the picked image shows in the editing area')
  const live = frame.locator('.cms-rich-text img')
  await live.waitFor()
  check((await live.getAttribute('alt')) === `A "wide" lake ${run}`, 'the live preview shows the unsaved image with its alt text')
  check((await live.getAttribute('src')) === `/media/${media}/1/${filename}`, 'the live preview image has its original as src')
  check((await stored()) === '<p>Before</p><p>After</p>', 'nothing is saved yet')
  await shot('inserted-with-live-preview')

  await page.getByRole('button', { name: 'Save draft' }).click()
  await page.getByRole('status').filter({ hasText: 'Draft saved.' }).waitFor()
  check((await stored()) === `<p>Before</p><img data-media="${media}"><p>After</p>`, `the stored text holds only the media id: ${await stored()}`)
  await page.getByRole('button', { name: 'Discard' }).waitFor({ state: 'detached' })
  check(true, 'nothing is unsaved after the save')

  await page.reload()
  await placed.waitFor()
  check((await loaded(placed)) === 800, 'the image shows after a reload')
  await page.getByRole('button', { name: 'Publish', exact: true }).click()
  await page.getByRole('status').filter({ hasText: 'Published.' }).waitFor()
  const published = await resolve()
  const preview = (await api('GET', `/pages/${created.id}/preview`)).sections[0].data.body
  check(/<img src="[^"]+" srcset="[^"]+ 800w" width="800" height="400" alt="A &quot;wide&quot; lake [^"]+">/.test(published.body), `the Read API answers a responsive image: ${published.body}`)
  check(preview === published.body, 'the draft preview answers the same HTML')
  check(published.tags.split(',').includes(`media:${media}`), `the answer carries media:${media}`)

  await call('PUT', `/media/items/${media}/file`, file(`new-${run}.png`, [180, 83, 9], 1200))
  const replaced = await resolve()
  check(replaced.body.includes(`src="/media/${media}/2/new-${run}.png"`) && replaced.body.includes('width="1200"'), 'after replacing the file the public answer shows the new one')

  const hostile = await api('POST', '/pages', {
    locales: {},
    sections: [
      {
        id: crypto.randomUUID(),
        type: 'rich_text',
        data: {
          body: {
            en:
              `<p>Imported</p><img data-media="${media}" src="https://evil.example/x" srcset="https://evil.example/x 2x" style="position:fixed" onerror="alert(1)">` +
              `<img src="https://evil.example/x" onerror="alert(1)"><img data-media="${media}&quot; onerror=&quot;alert(1)">` +
              `<img data-media="${crypto.randomUUID()}">`,
          },
        },
      },
    ],
  })
  const imported = hostile.draft.sections[0].data.body.en
  check(/^<p>Imported<\/p><img data-media="[0-9a-f-]{36}"><img data-media="[0-9a-f-]{36}">$/.test(imported), `an import keeps references only: ${imported}`)
  const importedPreview = (await api('GET', `/pages/${hostile.id}/preview`)).sections[0].data.body
  check(importedPreview.match(/<img/g).length === 1 && !importedPreview.includes('data-media'), 'an id with no media item leaves no image')

  const current = `new-${run}.png`
  const focusPage = await api('POST', '/pages', {
    locales: {},
    sections: [{ id: crypto.randomUUID(), type: 'rich_text', data: { body: { en: `<p>Before</p><img data-media="${media}">` } } }],
  })
  await page.goto(`${base}/admin/cms/pages/${focusPage.id}`)
  const button = toolbar.getByRole('button', { name: 'Image', exact: true })
  const focused = (locator) => locator.evaluate((el) => el === document.activeElement)
  const settled = async (locator, message) => {
    await picker.waitFor({ state: 'detached' })
    for (let i = 0; i < 20 && !(await focused(locator)); i++) await page.waitForTimeout(50)
    check(await focused(locator), message)
  }
  await text.getByText('Before').click()
  await page.keyboard.press('End')
  await button.click()
  await picker.getByRole('cell', { name: current }).waitFor()
  await page.keyboard.press('Escape')
  await settled(button, 'Escape in the picker returns the focus to the Image button')
  const pick = {
    mouse: async () => {
      await button.click()
      await picker.getByRole('cell', { name: current }).click()
    },
    keyboard: async () => {
      await button.focus()
      await page.keyboard.press('Enter')
      const row = picker.getByRole('row').filter({ hasText: current })
      await row.waitFor()
      await row.focus()
      await page.keyboard.press('Enter')
    },
  }
  for (const [how, choose] of Object.entries(pick)) {
    await choose()
    await settled(text, `a pick by ${how} leaves the focus in the text`)
    await page.keyboard.type(`${how} typed`)
    await text.getByText(`${how} typed`, { exact: true }).waitFor()
  }
  await page.getByRole('button', { name: 'Save draft' }).click()
  await page.getByRole('status').filter({ hasText: 'Draft saved.' }).waitFor()
  const typed = (await api('GET', `/pages/${focusPage.id}`)).draft.sections[0].data.body.en
  const reference = `<img data-media="${media}">`
  check(
    typed === `<p>Before</p>${reference}<p>mouse typed</p>${reference}<p>keyboard typed</p>${reference}`,
    `text typed after each pick is saved and no image is lost: ${typed}`,
  )

  await page.goto(`${base}/admin/cms/pages/${created.id}`)
  await placed.waitFor()
  await placed.click()
  await shot('image-selected')
  await page.keyboard.press('Backspace')
  await placed.waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'Save draft' }).click()
  await page.getByRole('status').filter({ hasText: 'Draft saved.' }).waitFor()
  check((await stored()) === '<p>Before</p><p>After</p>', 'Backspace on the selected image removes it from the saved text')
}
