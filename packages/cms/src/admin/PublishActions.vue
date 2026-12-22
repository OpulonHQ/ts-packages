<script setup lang="ts">
import { useI18n } from '@opulonjs/admin'
import { type DropdownMenuItem, UButton, UDropdownMenu } from '@opulonjs/ui'
import ConfirmDialog from '@opulonjs/ui/components/ConfirmDialog'
import StatusBadge from '@opulonjs/ui/components/StatusBadge'
import { computed, ref } from 'vue'
import type { PageStatus } from '../api.ts'
import ShareDraft from './ShareDraft.vue'
import type { ShareTarget } from './use-cms.ts'

const props = defineProps<{
  status: PageStatus
  published: boolean
  pending: boolean
  canEdit: boolean
  canPublish: boolean
  deletable?: boolean
  liveUrl?: string
  draftUrl?: string
  share?: ShareTarget
}>()
const emit = defineEmits<{ publish: []; unpublish: []; delete: [] }>()

const { t } = useI18n()
const unpublishing = ref(false)
const unpublish = () => {
  unpublishing.value = false
  emit('unpublish')
}
const more = computed<DropdownMenuItem[]>(() => [
  ...(props.canPublish && props.published
    ? [
        {
          label: t('cms.page.unpublish'),
          icon: 'i-lucide-eye-off',
          onSelect: () => (unpublishing.value = true),
        },
      ]
    : []),
  ...(props.canEdit && props.deletable
    ? [
        {
          label: t('cms.page.delete'),
          icon: 'i-lucide-trash-2',
          color: 'error' as const,
          onSelect: () => emit('delete'),
        },
      ]
    : []),
])
</script>

<template>
  <StatusBadge
    :status="status"
    :label="t(`cms.status.${status}`)"
    :color="status === 'changed' ? 'warning' : undefined"
  />
  <UButton
    v-if="liveUrl"
    :href="liveUrl"
    external
    target="_blank"
    rel="noopener"
    :label="t('cms.page.viewLive')"
    trailing-icon="i-lucide-external-link"
    color="neutral"
    variant="outline"
  />
  <UButton
    v-if="draftUrl"
    :href="draftUrl"
    external
    target="_blank"
    rel="noopener"
    :label="t('cms.page.viewDraft')"
    trailing-icon="i-lucide-external-link"
    color="neutral"
    variant="outline"
  />
  <ShareDraft v-if="share && draftUrl && canEdit" :target="share" :draft-url="draftUrl" />
  <UButton
    v-if="canEdit && canPublish"
    :label="t('cms.page.publish')"
    icon="i-lucide-globe"
    :loading="pending"
    @click="$emit('publish')"
  />
  <UDropdownMenu v-if="more.length" :items="more" :content="{ align: 'end' }" :disabled="pending">
    <UButton
      icon="i-lucide-ellipsis"
      color="neutral"
      variant="ghost"
      :aria-label="t('cms.page.moreActions')"
    />
  </UDropdownMenu>
  <ConfirmDialog
    v-model:open="unpublishing"
    :title="t('cms.unpublish.title')"
    :description="t('cms.unpublish.description')"
    :confirm-label="t('cms.page.unpublish')"
    danger
    @confirm="unpublish"
  />
</template>
