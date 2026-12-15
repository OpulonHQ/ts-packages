/** A rectangle on the crop canvas, in CSS pixels. */
export type Box = { x: number; y: number; width: number; height: number }

/** The area to keep, in whole pixels of the source image and inside it. */
export type CropRect = { x: number; y: number; width: number; height: number }

type Size = { width: number; height: number }

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

/** `shown` is where the whole image sits on the canvas; the image is never rotated. */
export const toCropRect = (selection: Box, shown: Box, natural: Size): CropRect => {
  const scale = natural.width / shown.width
  const x = clamp(Math.round((selection.x - shown.x) * scale), 0, natural.width - 1)
  const y = clamp(Math.round((selection.y - shown.y) * scale), 0, natural.height - 1)
  return {
    x,
    y,
    width: clamp(Math.round(selection.width * scale), 1, natural.width - x),
    height: clamp(Math.round(selection.height * scale), 1, natural.height - y),
  }
}

export const toSelection = (crop: CropRect, shown: Box, natural: Size): Box => {
  const scale = shown.width / natural.width
  return {
    x: shown.x + crop.x * scale,
    y: shown.y + crop.y * scale,
    width: crop.width * scale,
    height: crop.height * scale,
  }
}

export const fitInside = (box: Box, bounds: Box, moved: boolean): Box => {
  if (moved) {
    const width = Math.min(box.width, bounds.width)
    const height = Math.min(box.height, bounds.height)
    return {
      x: clamp(box.x, bounds.x, bounds.x + bounds.width - width),
      y: clamp(box.y, bounds.y, bounds.y + bounds.height - height),
      width,
      height,
    }
  }
  const x = Math.max(box.x, bounds.x)
  const y = Math.max(box.y, bounds.y)
  return {
    x,
    y,
    width: Math.min(box.x + box.width, bounds.x + bounds.width) - x,
    height: Math.min(box.y + box.height, bounds.y + bounds.height) - y,
  }
}

/** The image moved no further than keeps the whole frame on it; the frame fits the image. */
export const panInside = (image: Box, frame: Box): Box => ({
  ...image,
  x: clamp(image.x, frame.x + frame.width - image.width, frame.x),
  y: clamp(image.y, frame.y + frame.height - image.height, frame.y),
})

const outputTypes: Record<string, string> = {
  'image/jpeg': 'image/jpeg',
  'image/png': 'image/png',
  'image/webp': 'image/webp',
  'image/avif': 'image/webp',
}

export const cropOutput = (
  item: { filename: string; mime: string },
  copy: boolean,
): { name: string; type: string } | undefined => {
  const type = outputTypes[item.mime]
  if (!type) return undefined
  const dot = item.filename.lastIndexOf('.')
  const base = dot > 0 ? item.filename.slice(0, dot) : item.filename
  const extension =
    type === item.mime && dot > 0 ? item.filename.slice(dot + 1) : type.slice('image/'.length)
  return { name: `${base}${copy ? '-cropped' : ''}.${extension}`, type }
}
