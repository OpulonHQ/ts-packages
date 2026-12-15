import { expect, test } from 'vitest'
import { cropOutput, fitInside, panInside, toCropRect, toSelection } from '../src/admin/crop.ts'

const natural = { width: 800, height: 600 }
const shown = { x: 30, y: 12, width: 320, height: 240 }

test('a selection on the canvas is a rectangle in source pixels', () => {
  expect(toCropRect({ x: 70, y: 52, width: 160, height: 120 }, shown, natural)).toEqual({
    x: 100,
    y: 100,
    width: 400,
    height: 300,
  })
})

test('a typed source size survives the trip through the canvas', () => {
  const crop = { x: 13, y: 7, width: 401, height: 299 }
  expect(toCropRect(toSelection(crop, shown, natural), shown, natural)).toEqual(crop)
})

test('the crop rectangle stays whole pixels inside the image', () => {
  expect(toCropRect({ x: 0, y: 0, width: 1000, height: 1000 }, shown, natural)).toEqual({
    x: 0,
    y: 0,
    width: 800,
    height: 600,
  })
  expect(toCropRect({ x: 349.9, y: 251.9, width: 0.1, height: 0.1 }, shown, natural)).toEqual({
    x: 799,
    y: 599,
    width: 1,
    height: 1,
  })
})

test('a moved selection stops at the image edge and keeps its size', () => {
  expect(fitInside({ x: 0, y: 200, width: 100, height: 80 }, shown, true)).toEqual({
    x: 30,
    y: 172,
    width: 100,
    height: 80,
  })
})

test('a resized selection is cut at the image edge', () => {
  expect(fitInside({ x: 0, y: 200, width: 100, height: 80 }, shown, false)).toEqual({
    x: 30,
    y: 200,
    width: 70,
    height: 52,
  })
})

test('the output keeps the type and name, and AVIF becomes WebP', () => {
  expect(cropOutput({ filename: 'team.photo.jpeg', mime: 'image/jpeg' }, false)).toEqual({
    name: 'team.photo.jpeg',
    type: 'image/jpeg',
  })
  expect(cropOutput({ filename: 'logo.png', mime: 'image/png' }, true)).toEqual({
    name: 'logo-cropped.png',
    type: 'image/png',
  })
  expect(cropOutput({ filename: 'hero.avif', mime: 'image/avif' }, false)).toEqual({
    name: 'hero.webp',
    type: 'image/webp',
  })
})

test('an animation or a PDF cannot be cropped', () => {
  expect(cropOutput({ filename: 'spin.gif', mime: 'image/gif' }, false)).toBeUndefined()
  expect(cropOutput({ filename: 'menu.pdf', mime: 'application/pdf' }, true)).toBeUndefined()
})

test('a pan stops at the frame edge on each axis on its own', () => {
  const frame = { x: 100, y: 0, width: 100, height: 240 }
  expect(panInside({ x: -50, y: 9, width: 320, height: 240 }, frame)).toEqual({
    x: -50,
    y: 0,
    width: 320,
    height: 240,
  })
  expect(panInside({ x: -400, y: 0, width: 320, height: 240 }, frame).x).toBe(-120)
  expect(panInside({ x: 150, y: 0, width: 320, height: 240 }, frame).x).toBe(100)
})
