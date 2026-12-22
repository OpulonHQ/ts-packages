<script setup lang="ts">
import { useI18n } from '@opulonjs/admin'
import { formatDateTime, UButton, UInput, UModal } from '@opulonjs/ui'
import { ref, shallowRef, watch } from 'vue'
import type { ShareLinkInfo } from '../api.ts'
import ActionStatus from './ActionStatus.vue'
import { type ShareTarget, useAction, useShareLink } from './use-cms.ts'

const props = defineProps<{ target: ShareTarget; draftUrl: string }>()

const { t, locale } = useI18n()
const api = useShareLink(() => props.target)
const { pending, status, run, invalidate } = useAction(() => t('cms.errors.failed'))

const open = ref(false)
const loaded = ref(false)
const link = shallowRef<ShareLinkInfo | null>(null)
const manual = ref<string>()

watch(open, (now) => {
  invalidate()
  loaded.value = false
  manual.value = undefined
  if (now)
    void run(
      async () => ({ current: await api.get() }),
      '',
      ({ current }) => {
        link.value = current
        loaded.value = true
      },
    )
})

const withToken = (token: string) => {
  const url = new URL(props.draftUrl)
  url.searchParams.set('token', token)
  return url.href
}
const copy = async () => {
  manual.value = undefined
  await run(async (current) => {
    const created = await api.create()
    if (!current()) return
    link.value = created
    const url = withToken(created.token)
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      manual.value = url
    }
  }, t('cms.share.copied'))
  if (manual.value && status.value?.kind === 'ok')
    status.value = { kind: 'ok', message: t('cms.share.manual') }
}
const revoke = async () => {
  manual.value = undefined
  await run(
    async () => {
      await api.revoke()
      return true
    },
    t('cms.share.revoked'),
    () => (link.value = null),
  )
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="t('cms.share.open')"
    :description="t('cms.share.description')"
    :dismissible="!pending"
    :close="!pending"
  >
    <UButton
      :label="t('cms.share.open')"
      icon="i-lucide-share-2"
      color="neutral"
      variant="outline"
    />
    <template #body>
      <ActionStatus :status="status" />
      <UInput
        v-if="manual"
        :model-value="manual"
        :aria-label="t('cms.share.link')"
        readonly
        class="mb-4 w-full"
      />
      <p v-if="loaded" class="text-sm">
        <template v-if="link">
          {{ t('cms.share.expires', { date: formatDateTime(link.expiresAt, locale) }) }}
          {{ t('cms.share.replaces') }}
        </template>
        <template v-else>{{ t('cms.share.none') }}</template>
      </p>
    </template>
    <template #footer>
      <UButton
        :label="t(link ? 'cms.share.copyNew' : 'cms.share.copy')"
        icon="i-lucide-link"
        :loading="pending"
        :disabled="!loaded"
        @click="copy"
      />
      <UButton
        v-if="link"
        :label="t('cms.share.revoke')"
        icon="i-lucide-link-2-off"
        color="error"
        variant="outline"
        :disabled="pending || !loaded"
        @click="revoke"
      />
    </template>
  </UModal>
</template>
