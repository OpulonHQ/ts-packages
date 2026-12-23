<script setup lang="ts">
import { useI18n } from '@opulonjs/admin'
import { UButton, UInput } from '@opulonjs/ui'
import { computed, ref, shallowRef, watch } from 'vue'
import { type Item, labelText, type Page } from '../api.ts'
import { type LinkTarget, linkTarget } from './link-target.ts'
import { pageTitle, shownLocale, useAction, useCmsContext, useContent } from './use-cms.ts'

interface Result {
  readonly id: string
  readonly title: string
  readonly kind: string
  readonly load: () => Promise<Page | Item>
}

const emit = defineEmits<{ pick: [href: string] }>()

const perSource = 10
const { t, locale: adminLocale } = useI18n()
const { definitions, contentLocale } = useCmsContext()
const content = useContent()
const { pending, status, run, invalidate } = useAction(() => t('cms.errors.failed'))

const text = ref('')
const results = shallowRef<ReadonlyArray<Result>>()
const chosen = shallowRef<{ readonly id: string; readonly target: LinkTarget }>()
const heading = ref<string>()
const locale = computed(() => shownLocale(content.contentLocales.value, contentLocale.value))

const findPages = async (wanted: string): Promise<ReadonlyArray<Result>> => {
  const has = (value: string) => value.toLowerCase().includes(wanted.toLowerCase())
  return (await content.listPages({ locale: locale.value })).rows
    .filter((row) => row.locales.includes(locale.value))
    .map((row) => ({ row, title: pageTitle(definitions, row, adminLocale.value) }))
    .filter(({ row, title }) => has(title) || has(row.title) || has(row.path))
    .toSorted((a, b) => a.title.localeCompare(b.title, adminLocale.value))
    .slice(0, perSource)
    .map(({ row, title }) => ({
      id: row.id,
      title,
      kind: t('cms.linkTarget.page'),
      load: () => content.getPage(row.id),
    }))
}
const findItems =
  (collection: string, kind: string) =>
  async (wanted: string): Promise<ReadonlyArray<Result>> =>
    (
      await content.listItems(collection, {
        search: wanted,
        availableIn: locale.value,
        locale: locale.value,
        perPage: perSource,
        sort: 'title',
        direction: 'asc',
      })
    ).rows.map((row) => ({
      id: row.id,
      title: row.title,
      kind,
      load: () => content.getItem(row.id),
    }))
const sources = computed(() => [
  ...(content.can('cms.pages.view') ? [findPages] : []),
  ...(content.can('cms.collections.view')
    ? Object.entries(definitions.collections)
        .filter(([, collection]) => collection.routed)
        .map(([key, collection]) => findItems(key, labelText(collection.label, adminLocale.value)))
    : []),
])

const show = (found?: ReadonlyArray<Result>) => {
  results.value = found
  chosen.value = undefined
}
watch(text, () => {
  invalidate()
  const wanted = text.value.trim()
  if (wanted === '') return show()
  void run(
    async (current) => {
      await new Promise((resolve) => setTimeout(resolve, 250))
      if (current()) return (await Promise.all(sources.value.map((find) => find(wanted)))).flat()
    },
    '',
    show,
  )
})

const choose = (result: Result) => {
  invalidate()
  chosen.value = undefined
  void run(
    async () => {
      const target = linkTarget(
        definitions,
        content.contentLocales.value,
        await result.load(),
        locale.value,
      )
      if (!target) throw new Error(`"${result.title}" has no path in ${locale.value}`)
      return target
    },
    '',
    (target) => {
      chosen.value = { id: result.id, target }
      heading.value = undefined
      emit('pick', target.path)
    },
  )
}
const chooseHeading = (path: string, id: string) => {
  heading.value = id
  emit('pick', `${path}#${id}`)
}

const notice = computed(() => {
  if (pending.value) return t('cms.linkTarget.loading')
  if (status.value?.kind === 'error') return ''
  if (results.value?.length === 0) return t('cms.linkTarget.empty')
  const target = chosen.value?.target
  if (!target) return ''
  return [
    ...(target.headings.length === 0 ? [t('cms.linkTarget.noHeadings')] : []),
    ...(target.hasHeadingsWithoutId ? [t('cms.linkTarget.unaddressed')] : []),
  ].join(' ')
})
</script>

<template>
  <div v-if="sources.length > 0" data-link-target class="space-y-2 border-t border-default pt-2">
    <UInput
      v-model="text"
      size="sm"
      icon="i-lucide-search"
      :placeholder="t('cms.linkTarget.search')"
      :aria-label="t('cms.linkTarget.search')"
      class="w-full"
      @keydown.enter.prevent
    />
    <p role="status" class="text-xs text-muted empty:sr-only">{{ notice }}</p>
    <p v-if="status?.kind === 'error'" role="alert" class="text-xs text-error">
      {{ status.message }}
    </p>
    <div
      v-if="results?.length"
      role="group"
      :aria-label="t('cms.linkTarget.results')"
      class="flex max-h-48 flex-col gap-1 overflow-y-auto"
    >
      <template v-for="result in results" :key="result.id">
        <UButton
          size="xs"
          color="neutral"
          :variant="chosen?.id === result.id ? 'soft' : 'ghost'"
          :aria-pressed="chosen?.id === result.id"
          class="justify-between text-left"
          @click="choose(result)"
        >
          <span class="min-w-0 break-words">{{ result.title }}</span>
          <span class="shrink-0 text-muted">{{ result.kind }}</span>
        </UButton>
        <div
          v-if="chosen?.id === result.id && chosen.target.headings.length > 0"
          role="group"
          :aria-label="t('cms.linkTarget.headings', { title: result.title })"
          class="flex flex-col gap-1 pl-3"
        >
          <UButton
            v-for="(found, index) in chosen.target.headings"
            :key="index"
            size="xs"
            color="neutral"
            :variant="heading === found.id ? 'soft' : 'ghost'"
            icon="i-lucide-heading"
            :label="found.text"
            :aria-pressed="heading === found.id"
            class="justify-start text-left"
            @click="chooseHeading(chosen.target.path, found.id)"
          />
        </div>
      </template>
    </div>
  </div>
</template>
