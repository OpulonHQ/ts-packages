<script setup lang="ts">
import { useI18n } from '@opulonjs/admin'
import { UButton } from '@opulonjs/ui'
import FieldNumber from '@opulonjs/ui/components/Field/Number'
import Cropper, { type CropperImage, type CropperSelection } from 'cropperjs'
import { onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef } from 'vue'
import type { MediaItem } from '../api.ts'
import {
  type Box,
  type CropRect,
  cropOutput,
  fitInside,
  panInside,
  toCropRect,
  toSelection,
} from './crop.ts'

const props = defineProps<{ item: MediaItem; pending: boolean; copyBlocked: boolean }>()
const emit = defineEmits<{ save: [file: File]; copy: [file: File]; cancel: []; failed: [] }>()

const { t } = useI18n()
const source = useTemplateRef<HTMLImageElement>('source')
const loaded = shallowRef<HTMLImageElement>()
const crop = ref<CropRect>()
const encoding = ref(false)

const template = [
  '<cropper-canvas background style="height:100%">',
  '<cropper-image scalable translatable></cropper-image>',
  '<cropper-shade hidden></cropper-shade>',
  '<cropper-handle action="move" plain></cropper-handle>',
  '<cropper-selection initial-coverage="1" movable resizable precise>',
  '<cropper-grid bordered covered></cropper-grid>',
  '<cropper-handle action="move" theme-color="rgba(255, 255, 255, 0.35)"></cropper-handle>',
  ...['n', 'e', 's', 'w', 'ne', 'nw', 'se', 'sw'].map(
    (side) => `<cropper-handle action="${side}-resize"></cropper-handle>`,
  ),
  '</cropper-selection>',
  '</cropper-canvas>',
].join('')

let cropper: Cropper | undefined
let image: CropperImage | null = null
let selection: CropperSelection | null = null
// cropperjs fires the image's `change` before it applies the transform, so the frame placed in
// that handler has to measure against where the image is about to sit.
let incoming: Box | undefined

const natural = (from: HTMLImageElement) => ({
  width: from.naturalWidth,
  height: from.naturalHeight,
})
const shown = (): Box | undefined => {
  if (incoming) return incoming
  const canvas = cropper?.getCropperCanvas()?.getBoundingClientRect()
  const rect = image?.getBoundingClientRect()
  return canvas && rect
    ? { x: rect.x - canvas.x, y: rect.y - canvas.y, width: rect.width, height: rect.height }
    : undefined
}
const differs = (a: Box, b: Box) =>
  (['x', 'y', 'width', 'height'] as const).some((key) => Math.abs(a[key] - b[key]) > 0.01)
const boxOf = ({ x, y, width, height }: CropperSelection): Box => ({ x, y, width, height })
const place = (box: Box) => selection?.$change(box.x, box.y, box.width, box.height)

function selectionChanged(event: Event) {
  const from = loaded.value
  const bounds = shown()
  if (!from || !bounds || !selection) return
  const box = (event as CustomEvent<Box>).detail
  const moved = !differs({ ...box, x: 0, y: 0 }, { ...boxOf(selection), x: 0, y: 0 })
  const fitted = fitInside(box, bounds, moved)
  if (fitted.width < 1 || fitted.height < 1) return event.preventDefault()
  if (differs(fitted, box)) {
    event.preventDefault()
    place(fitted)
    return
  }
  crop.value = toCropRect(box, bounds, natural(from))
}

function imageChanged(event: Event) {
  const from = loaded.value
  const current = shown()
  if (!from || !selection || !image || !current) return
  const next = (event as CustomEvent<Box>).detail
  const box = boxOf(selection)
  if (!differs({ ...next, x: 0, y: 0 }, { ...current, x: 0, y: 0 })) {
    const allowed = panInside(next, box)
    if (differs(allowed, next)) {
      event.preventDefault()
      if (differs(allowed, current)) image.$move(allowed.x - current.x, allowed.y - current.y)
      return
    }
    crop.value = toCropRect(box, next, natural(from))
    return
  }
  const fitted = fitInside(box, next, false)
  if (fitted.width < 1 || fitted.height < 1) return event.preventDefault()
  incoming = next
  try {
    place(fitted)
    crop.value = toCropRect(fitted, next, natural(from))
  } finally {
    incoming = undefined
  }
}

function resize(size: { width?: number | null; height?: number | null }) {
  const from = loaded.value
  const current = crop.value
  const bounds = shown()
  if (!from || !current || !bounds) return
  const width = Math.min(Math.max(Math.round(size.width ?? current.width), 1), from.naturalWidth)
  const height = Math.min(
    Math.max(Math.round(size.height ?? current.height), 1),
    from.naturalHeight,
  )
  place(
    toSelection(
      {
        x: Math.min(current.x, from.naturalWidth - width),
        y: Math.min(current.y, from.naturalHeight - height),
        width,
        height,
      },
      bounds,
      natural(from),
    ),
  )
}

const arrows: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}
function nudge(event: KeyboardEvent) {
  const direction = arrows[event.key]
  if (!direction || !selection) return
  event.preventDefault()
  const step = event.shiftKey ? 10 : 1
  selection.$move(direction[0] * step, direction[1] * step)
}

async function output(copy: boolean) {
  const from = loaded.value
  const rect = crop.value
  const out = cropOutput(props.item, copy)
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (encoding.value) return
  if (!from || !rect || !out || !context) return emit('failed')
  encoding.value = true
  canvas.width = rect.width
  canvas.height = rect.height
  context.drawImage(from, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, out.type, 0.92))
  encoding.value = false
  if (!blob) return emit('failed')
  const file = new File([blob], out.name, { type: out.type })
  if (copy) emit('copy', file)
  else emit('save', file)
}

onMounted(async () => {
  if (!source.value) return
  cropper = new Cropper(source.value, { template })
  image = cropper.getCropperImage()
  selection = cropper.getCropperSelection()
  if (!image || !selection) return
  selection.addEventListener('change', selectionChanged)
  image.addEventListener('change', imageChanged)
  try {
    loaded.value = await image.$ready()
  } catch {
    return emit('failed')
  }
  const bounds = shown()
  if (bounds) crop.value = toCropRect(boxOf(selection), bounds, natural(loaded.value))
})
onBeforeUnmount(() => cropper?.destroy())
</script>

<template>
  <div class="space-y-3">
    <div
      tabindex="0"
      role="group"
      :aria-label="t('media.crop.area')"
      class="h-72 overflow-hidden rounded-md bg-elevated focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      @keydown="nudge"
    >
      <img ref="source" :src="item.url" alt="" />
    </div>
    <p class="text-sm text-muted">{{ t('media.crop.help') }}</p>
    <div class="flex flex-wrap items-end gap-2">
      <FieldNumber
        :model-value="crop?.width"
        name="cropWidth"
        :label="t('media.crop.width')"
        :min="1"
        :max="loaded?.naturalWidth"
        :step="1"
        :disabled="pending || !crop"
        class="w-32"
        @update:model-value="resize({ width: $event })"
      />
      <FieldNumber
        :model-value="crop?.height"
        name="cropHeight"
        :label="t('media.crop.height')"
        :min="1"
        :max="loaded?.naturalHeight"
        :step="1"
        :disabled="pending || !crop"
        class="w-32"
        @update:model-value="resize({ height: $event })"
      />
      <UButton
        color="neutral"
        variant="outline"
        icon="i-lucide-zoom-in"
        :aria-label="t('media.crop.zoomIn')"
        :disabled="!crop"
        @click="image?.$zoom(0.1)"
      />
      <UButton
        color="neutral"
        variant="outline"
        icon="i-lucide-zoom-out"
        :aria-label="t('media.crop.zoomOut')"
        :disabled="!crop"
        @click="image?.$zoom(-0.1)"
      />
    </div>
    <div class="flex flex-wrap gap-2">
      <UButton
        :label="t('media.crop.save')"
        :loading="pending || encoding"
        :disabled="!crop"
        @click="output(false)"
      />
      <UButton
        color="neutral"
        variant="outline"
        :label="t('media.crop.saveCopy')"
        :disabled="pending || encoding || copyBlocked || !crop"
        @click="output(true)"
      />
      <UButton
        color="neutral"
        variant="ghost"
        :label="t('media.crop.cancel')"
        :disabled="pending"
        @click="emit('cancel')"
      />
    </div>
    <p v-if="copyBlocked" class="text-sm text-muted">{{ t('media.crop.copyBlocked') }}</p>
  </div>
</template>
