<script setup lang="ts">
/**
 * One collection item: its languages, path and SEO per content locale (routed collections
 * only), the collection's fields, and save draft / publish / unpublish / delete.
 */
import { CachePurgeNotice, useI18n, useNavTarget } from '@opulonjs/admin'
import { UCard } from '@opulonjs/ui'
import ConfirmDialog from '@opulonjs/ui/components/ConfirmDialog'
import LocaleSwitch from '@opulonjs/ui/components/LocaleSwitch'
import PageHeader from '@opulonjs/ui/components/PageHeader'
import { computed, provide, ref, shallowRef, watch, useTemplateRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { type Item, type ItemDocument, labelText, type PageLocale } from '../api.ts'
import { emptyLocale } from '../localize.ts'
import { documentPathKey } from './context.ts'
import RevisionHistory from './RevisionHistory.vue'
import FieldsForm from './FieldsForm.vue'
import LocaleAvailability from './LocaleAvailability.vue'
import LocaleDetails from './LocaleDetails.vue'
import PublishActions from './PublishActions.vue'
import ActionStatus from './ActionStatus.vue'
import {
  documentPath,
  useAction,
  useCmsContext,
  useContent,
  useContentLocale,
  useDraftChanges,
  useFocusReturn,
  viewLinks,
} from './use-cms.ts'

interface Draft {
  locales: Record<string, PageLocale>
  data: Record<string, unknown>
}

const { t, locale } = useI18n()
const content = useContent()
const context = useCmsContext()
const { definitions } = context
const route = useRoute()
const router = useRouter()
const { pending, status, run, invalidate } = useAction(() => t('cms.errors.failed'))

const item = shallowRef<Item>()
const draft = ref<Draft>()
const baseline = shallowRef<Draft>()
const missing = ref(false)
const confirming = ref(false)
const revisionPending = ref(false)

const locales = computed(() => content.contentLocales.value)
const canEdit = computed(() => content.can('cms.collections.edit'))
const locked = computed(() => !canEdit.value || pending.value || revisionPending.value)
const contentLocale = useContentLocale(() => locales.value, status)
const form = useTemplateRef<HTMLFormElement>('form')
provide(
  documentPathKey,
  computed(() =>
    item.value && draft.value
      ? documentPath(
          locales.value,
          { draft: draft.value, published: item.value.published },
          contentLocale.value,
        )
      : undefined,
  ),
)
useFocusReturn(
  () => pending.value || revisionPending.value,
  () => form.value,
)
const collection = computed(() =>
  item.value ? definitions.collections[item.value.collection] : undefined,
)
const links = computed(() =>
  item.value && collection.value?.routed
    ? viewLinks(context, item.value, contentLocale.value, item.value.collection)
    : {},
)
const collectionLabel = computed(() => labelText(collection.value?.label, locale.value))

useNavTarget(() =>
  item.value
    ? { route: 'cms.collections', params: { collection: item.value.collection } }
    : undefined,
)

const toDraft = (document: ItemDocument): Draft => {
  // A deep, mutable copy: JSON documents only.
  const copy: Draft = {
    locales: Object.fromEntries(
      Object.entries(document.locales).map(([code, value]) => [code, structuredClone(value)]),
    ),
    data: structuredClone(document.data),
  }
  for (const code of locales.value)
    copy.locales[code] ??= { ...emptyLocale(), available: !collection.value?.routed }
  return copy
}
const show = (next: Item) => {
  item.value = next
  draft.value = toDraft(next.draft)
  baseline.value = toDraft(next.draft)
}

let loadTicket = 0
watch(
  () => String(route.params.id),
  async (id) => {
    const request = ++loadTicket
    invalidate()
    item.value = undefined
    draft.value = undefined
    baseline.value = undefined
    missing.value = false
    try {
      const next = await content.getItem(id)
      if (request === loadTicket) show(next)
    } catch {
      if (request === loadTicket) missing.value = true
    }
  },
  { immediate: true },
)

const saveDraft = () => content.saveItem(item.value!.id, item.value!.version, draft.value!)
const save = () => run(saveDraft, t('cms.page.saved'), show)

// Publishing publishes what is on screen: the draft is saved first, under the same lock.
const publish = () =>
  run(
    async (current) => {
      const saved = await saveDraft()
      if (!current()) return
      item.value = saved
      baseline.value = toDraft(saved.draft)
      return content.publishItem(saved.id, saved.version)
    },
    t('cms.page.published'),
    show,
  )
const unpublish = () =>
  run(
    () => content.unpublishItem(item.value!.id),
    t('cms.item.unpublished'),
    (next) => (item.value = next),
  )
async function remove() {
  confirming.value = false
  const collectionKey = item.value!.collection
  await run(() => content.removeItem(item.value!.id), '')
  if (status.value?.kind !== 'ok') return
  draft.value = baseline.value
  await router.push({ name: 'cms.collections', params: { collection: collectionKey } })
}
const reload = (done = '') => run(() => content.getItem(item.value!.id), done, show)
useDraftChanges({
  draft,
  baseline,
  save,
  busy: () => pending.value || revisionPending.value,
})
</script>

<template>
  <section>
    <p v-if="missing" role="alert" class="text-sm text-error">{{ t('cms.errors.notFound') }}</p>
    <template v-else-if="item && draft && collection">
      <PageHeader
        :title="item.title"
        :breadcrumbs="[
          {
            label: collectionLabel,
            to: { name: 'cms.collections', params: { collection: item.collection } },
          },
          { label: item.title },
        ]"
      >
        <template #actions>
          <PublishActions
            :status="item.status"
            :published="item.published !== null"
            :pending="pending || revisionPending"
            :can-edit="canEdit"
            :can-publish="content.can('cms.collections.publish')"
            deletable
            :share="{ kind: 'item', id: item.id }"
            v-bind="links"
            @publish="publish"
            @unpublish="unpublish"
            @delete="confirming = true"
          />
        </template>
      </PageHeader>

      <CachePurgeNotice :pending="pending || revisionPending" class="mb-4" />
      <ActionStatus :status="status" @reload="reload()" />

      <LocaleSwitch v-model="contentLocale" :locales="locales" class="mb-4" />
      <form ref="form" tabindex="-1" :aria-label="item.title" @submit.prevent="save">
        <fieldset :disabled="pending || revisionPending" class="min-w-0 space-y-6">
          <UCard>
            <template v-if="collection.routed" #header>
              <h2 class="font-semibold text-highlighted">{{ t('cms.item.details') }}</h2>
            </template>
            <LocaleAvailability :value="draft.locales" :locales="locales" :disabled="locked" />
            <LocaleDetails
              v-if="collection.routed"
              class="mt-6"
              :value="draft.locales"
              :locales="locales"
              :locale="contentLocale"
              :disabled="locked"
            />
          </UCard>
          <UCard>
            <template #header>
              <h2 class="font-semibold text-highlighted">{{ t('cms.item.content') }}</h2>
            </template>
            <FieldsForm
              v-model:data="draft.data"
              :group="collection"
              :locales="locales"
              :locale="contentLocale"
              name="data"
              :disabled="locked"
            />
          </UCard>
        </fieldset>
      </form>
      <RevisionHistory
        v-if="item"
        v-model:content-locale="contentLocale"
        :version="item.version"
        kind="item"
        :document-ref="item.id"
        :collection="item.collection"
        :published-revision-id="item.publishedRevisionId"
        :can-restore="content.can('cms.collections.publish')"
        :disabled="pending"
        @busy="revisionPending = $event"
        @restored="reload(t('cms.revisions.restored'))"
        @reload="reload()"
      />

      <ConfirmDialog
        v-model:open="confirming"
        :title="t('cms.item.deleteTitle')"
        :description="t('cms.item.deleteWarning')"
        :confirm-label="t('cms.page.delete')"
        :loading="pending || revisionPending"
        danger
        @confirm="remove"
      />
    </template>
  </section>
</template>
