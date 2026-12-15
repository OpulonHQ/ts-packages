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
const png = (width, height) => {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 2, 0, 0, 0], 8)
  const rows = Buffer.alloc((width * 3 + 1) * height)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      rows.set([x % 256, y % 256, ((x >> 6) + (y >> 6)) % 2 ? 200 : 40], y * (width * 3 + 1) + 1 + x * 3)
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}
const pngSize = (bytes) => `${bytes.readUInt32BE(16)} × ${bytes.readUInt32BE(20)}`

export default async (ctx) => {
  const { page, base, shot, check } = ctx
  await signedIn(ctx)
  const stem = `crop-${Date.now().toString(36)}`
  await page.goto(`${base}/admin/media`)
  await page.getByRole('table', { name: 'Media library' }).waitFor()
  const posted = () =>
    page.waitForResponse((r) => r.url().endsWith('/api/media/items') && r.request().method() === 'POST')
  const upload = posted()
  await page
    .getByLabel('Upload', { exact: true })
    .setInputFiles({ name: `${stem}.png`, mimeType: 'image/png', buffer: png(800, 600) })
  check((await upload).status() === 200, `POST /api/media/items 200 (${stem}.png)`)
  const details = page.getByRole('dialog', { name: 'Media details' })
  await details.getByText('800 × 600 px').waitFor()

  const width = details.getByRole('spinbutton', { name: 'Width (px)' })
  const height = details.getByRole('spinbutton', { name: 'Height (px)' })
  const original = async () => {
    const href = await details.getByRole('link', { name: 'Open original' }).getAttribute('href')
    const response = await page.request.get(new URL(href, base).toString())
    return { href, status: response.status(), size: pngSize(await response.body()) }
  }
  const openCrop = async (full) => {
    await details.getByRole('button', { name: 'Crop', exact: true }).click()
    await details.locator('cropper-selection').waitFor()
    await page.waitForFunction(([el, value]) => el.value === value, [await width.elementHandle(), full])
  }
  const type = async (field, value) => {
    await field.fill(String(value))
    await field.press('Tab')
  }

  await openCrop('800')
  check((await height.inputValue()) === '600', 'Crop opens on the whole image: 800 × 600')
  await shot('crop-open')

  await details.getByRole('button', { name: 'Zoom in' }).click()
  await page.waitForFunction((el) => Number(el.value) < 800, await width.elementHandle())
  check(true, `Zoom in narrows the crop to ${await width.inputValue()} × ${await height.inputValue()}`)
  await details.getByRole('group', { name: /Crop area/ }).focus()
  const before = await details.locator('cropper-selection').boundingBox()
  await page.keyboard.press('Shift+ArrowLeft')
  const after = await details.locator('cropper-selection').boundingBox()
  check(after.x < before.x, `Shift+ArrowLeft moves the frame (${before.x} -> ${after.x})`)
  await shot('crop-zoomed')
  await type(width, 800)
  await type(height, 600)
  const zoomedIn = await details.locator('cropper-image').boundingBox()
  await details.getByRole('button', { name: 'Zoom out' }).click()
  await page.waitForFunction(
    ([el, before]) => el.getBoundingClientRect().width < before,
    [await details.locator('cropper-image').elementHandle(), zoomedIn.width],
  )
  check((await width.inputValue()) === '800', 'Zoom out works with the whole image selected')
  await details.getByRole('button', { name: 'Zoom in' }).click()

  await type(width, 400)
  await type(height, 300)
  const canvas = await details.locator('cropper-canvas').boundingBox()
  const drag = async (from, dx, dy) => {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x + dx, from.y + dy, { steps: 4 })
    await page.mouse.up()
  }
  const image = details.locator('cropper-image')
  const placed = await image.boundingBox()
  await drag({ x: canvas.x + canvas.width - 30, y: canvas.y + canvas.height - 30 }, -40, -20)
  const panned = await image.boundingBox()
  check(
    Math.round(placed.x - panned.x) === 40 && (await width.inputValue()) === '400',
    `dragging outside the frame pans the image by ${placed.x - panned.x} px and keeps the size`,
  )
  const corner = await details.locator('cropper-handle[action="se-resize"]').boundingBox()
  await drag({ x: corner.x + corner.width / 2, y: corner.y + corner.height / 2 }, -30, -30)
  const dragged = Number(await width.inputValue())
  check(dragged < 400, `dragging the corner handle resizes the crop to ${dragged} × ${await height.inputValue()}`)
  await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2)
  await page.mouse.wheel(0, -100)
  await page.waitForFunction(([el, value]) => Number(el.value) !== value, [await width.elementHandle(), dragged])
  check(true, `the wheel zooms: the same frame is now ${await width.inputValue()} px wide`)

  await type(width, 400)
  await type(height, 300)
  check(
    (await width.inputValue()) === '400' && (await height.inputValue()) === '300',
    'typed size is kept: 400 × 300',
  )
  await shot('crop-400x300')
  await drag({ x: canvas.x + canvas.width - 30, y: canvas.y + canvas.height - 30 }, -600, -400)
  const edge = await image.boundingBox()
  const stopped = await details.locator('cropper-selection').boundingBox()
  check(
    (await width.inputValue()) === '400' && (await height.inputValue()) === '300',
    `panning past the image edge keeps the typed size (${await width.inputValue()} × ${await height.inputValue()})`,
  )
  check(
    Math.abs(edge.x + edge.width - (stopped.x + stopped.width)) < 1.5 &&
      Math.abs(edge.y + edge.height - (stopped.y + stopped.height)) < 1.5,
    'the pan stops with the image edge at the frame edge',
  )
  check(
    (await details.locator('button', { hasText: 'Replace file' }).isDisabled()) &&
      (await details.getByLabel('Replace file').isDisabled()),
    'Replace file and its file input are disabled while cropping',
  )
  const copied = posted()
  let uploads = 0
  const countUpload = (r) => {
    if (r.url().endsWith('/api/media/items') && r.method() === 'POST') uploads += 1
  }
  page.on('request', countUpload)
  await details.getByRole('button', { name: 'Save as copy' }).dblclick()
  check((await copied).status() === 200, 'Save as copy: POST /api/media/items 200')
  await details.getByText('400 × 300 px').waitFor()
  page.off('request', countUpload)
  check(uploads === 1, `a double click on Save as copy uploads once (${uploads})`)
  await details.getByText(`${stem}-cropped.png`).waitFor()
  const copy = await original()
  check(copy.status === 200 && copy.size === '400 × 300', `GET ${copy.href} ${copy.status}, PNG is ${copy.size}`)
  await shot('copy-saved')

  await openCrop('400')
  await type(width, 200)
  await type(height, 100)
  const replaced = page.waitForResponse(
    (r) => /\/api\/media\/items\/[^/]+\/file$/.test(r.url()) && r.request().method() === 'PUT',
  )
  await details.getByRole('button', { name: 'Save crop' }).click()
  check((await replaced).status() === 200, 'Save crop: PUT /api/media/items/<id>/file 200')
  await details.getByText('200 × 100 px').waitFor()
  await details.getByRole('status').filter({ hasText: 'Crop saved.' }).waitFor()
  const cropped = await original()
  check(
    cropped.href !== copy.href && cropped.size === '200 × 100',
    `version URL changed to ${cropped.href}, PNG is ${cropped.size}`,
  )
  const old = await page.request.get(new URL(copy.href, base).toString())
  check(old.status() === 200, `the previous version still answers ${old.status()}`)
  await shot('crop-saved')

  await page.keyboard.press('Escape')
  await page.getByRole('cell', { name: `${stem}-cropped.png` }).first().waitFor()
  await shot('library-rows')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('cell', { name: `${stem}-cropped.png` }).first().click()
  await openCrop('200')
  const frame = await details.locator('cropper-selection').boundingBox()
  const cancel = details.getByRole('button', { name: 'Cancel' })
  const last = await cancel.boundingBox()
  check(
    frame.x >= 0 && frame.x + frame.width <= 390 && last.x + last.width <= 390,
    `at 390 px the frame (${Math.round(frame.width)} px wide) and the actions fit the panel`,
  )
  await shot('crop-phone')
  await cancel.click()
  await details.locator('figure img').waitFor()
  check((await details.locator('cropper-canvas').count()) === 0, 'Cancel returns to the preview')
}
