<script setup lang="ts">
/**
 * Email History → Schedules: every address a Schedule Setting campaign sent to,
 * skipped or failed on — with the list it came from, the template and the
 * email config that carried it.
 *
 * The same shape as the other history tabs: draft filters committed by Apply,
 * a dedicated COUNT beside the simple-paginated listing, one-row delete.
 *
 * It replaced the old Promotion tab. That tab listed `promotion_email_histories`,
 * which knows only site + address; the table is still written for newsletter
 * sends, because the after-verification email's 24-hour dedup reads it, but it
 * no longer has a screen of its own.
 */
import { ref, computed, onMounted } from 'vue'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import Select from 'primevue/select'
import MultiSelect from 'primevue/multiselect'
import InputText from 'primevue/inputtext'
import Button from 'primevue/button'
import Tag from 'primevue/tag'
import Paginator, { type PageState } from 'primevue/paginator'
import { useToast } from 'primevue/usetoast'
import HistoryDeleteButton from '@/components/HistoryDeleteButton.vue'
import RecordCount from '@/components/RecordCount.vue'
import { useSitesStore } from '@/stores/sitesStore'
import { browserTimezone } from '@/utils/dayFilters'
import { pageWindow, pagerMeta } from '@/utils/pagination'
import { splitTagSelection, withUntaggedOption } from '@/utils/tagSelection'
import { listReceiverTags } from '@/api/receiverTags'
import {
  countScheduleHistory,
  deleteScheduleHistory,
  listScheduleHistory,
  listScheduleHistorySchedules,
  type ScheduleHistoryFilters,
} from '@/api/scheduleHistory'
import type { ScheduleAudience, ScheduleProvider } from '@shared/types/emailSchedule'
import type { ReceiverTag } from '@shared/types/receiverTag'
import type { ScheduleHistorySchedule, ScheduleSendHistory, ScheduleSendStatus } from '@shared/types/scheduleSendHistory'

const props = withDefaults(defineProps<{ embedded?: boolean }>(), { embedded: false })

const sitesStore = useSitesStore()
const toast = useToast()

const items = ref<ScheduleSendHistory[]>([])
const loading = ref(false)
const total = ref(0)
const perPage = ref(50)
const first = ref(0)
const recordTotal = ref<number | null>(null)
const schedules = ref<ScheduleHistorySchedule[]>([])
const tagChoices = ref<ReceiverTag[]>([])

// ── Draft filters ────────────────────────────────────────────────────────────
const scheduleId = ref<number | null>(null)
const siteId = ref<number | null>(null)
const audience = ref<ScheduleAudience | null>(null)
const provider = ref<ScheduleProvider | null>(null)
const status = ref<ScheduleSendStatus | null>(null)
/*
 * The window, as `datetime-local` values: `YYYY-MM-DDTHH:mm`, or blank.
 *
 * Date AND time, because a daily campaign's runs are minutes apart and "the
 * 23:15 run" is what an operator is usually looking for — a whole day of a
 * list that sends every day is not a useful narrowing.
 *
 * These are LOCAL wall-clock strings and are sent as typed, paired with `tz`.
 * No conversion here on purpose: converting to UTC in the browser is what
 * `dayFilters` exists to warn against, and the server places the boundary in
 * `tz` itself (App\Support\DayWindow).
 */
const from = ref('')
const to = ref('')
const search = ref('')

/**
 * The zone the From/To values are read in — the browser's, which is also the
 * zone `formatDateTime()` renders the Sent column in. Shown on screen so the
 * two are provably the same one.
 */
const filterZone = browserTimezone()

/**
 * The tag picker, with "No tags" first — the same control, wording and pseudo
 * id as the Custom Receivers filter and the schedule form's audience picker,
 * from the same helper.
 *
 * They have to agree: a schedule narrowed to `black-friday` is checked here
 * against what it actually did, and a filter that read the selection
 * differently would answer a different question than the one that was asked.
 *
 * Empty is every row, tagged or not — exactly as this screen behaved before.
 */
const tagFilterIds = ref<number[]>([])

const tagFilterOptions = computed(() => withUntaggedOption(tagChoices.value))
const scheduleOptions = computed(() => [
  { label: 'All schedules', value: null },
  ...schedules.value.map((s) => ({ label: s.name, value: s.id })),
])
const siteOptions = computed(() => [
  { label: 'All sites', value: null },
  ...sitesStore.sites.map((s) => ({ label: s.name, value: s.id })),
])
const audienceOptions: { label: string; value: ScheduleAudience | null }[] = [
  { label: 'All lists', value: null },
  { label: 'Newsletters', value: 'newsletters' },
  { label: 'Mailgun Receivers', value: 'mailgun_receivers' },
  { label: 'Sendgrid Receivers', value: 'sendgrid_receivers' },
  { label: 'Warmup', value: 'warmup' },
]
const providerOptions: { label: string; value: ScheduleProvider | null }[] = [
  { label: 'All configs', value: null },
  { label: 'SMTP (.env)', value: 'smtp' },
  { label: 'SendGrid', value: 'sendgrid' },
  { label: 'Mailgun', value: 'mailgun' },
]
const statusOptions: { label: string; value: ScheduleSendStatus | null }[] = [
  { label: 'All statuses', value: null },
  { label: 'Sent', value: 'sent' },
  { label: 'Failed', value: 'failed' },
  { label: 'Skipped', value: 'skipped' },
]
const statusSeverity: Record<ScheduleSendStatus, string> = {
  sent: 'success',
  failed: 'danger',
  skipped: 'secondary',
}

type Filters = Omit<ScheduleHistoryFilters, 'page' | 'per_page'>

function draftFilters(): Filters {
  // The pseudo option is split back out: real ids narrow by tag, "No tags"
  // travels as its own flag. Neither key is sent when nothing is picked.
  const tags = splitTagSelection(tagFilterIds.value)

  return {
    schedule_id: scheduleId.value ?? undefined,
    site_id: siteId.value ?? undefined,
    audience: audience.value ?? undefined,
    provider: provider.value ?? undefined,
    status: status.value ?? undefined,
    from: from.value || undefined,
    to: to.value || undefined,
    search: search.value.trim() || undefined,
    tag_ids: tags.tagIds.length > 0 ? tags.tagIds : undefined,
    untagged: tags.untagged || undefined,
  }
}

/** The COMMITTED filters — paging never picks up edits that were not applied. */
const applied = ref<Filters>({})

/**
 * `tag_ids` is an ARRAY, so the identity test every other filter gets would
 * read every picked selection as dirty for ever — Apply would never disable
 * and the operator could not tell applied from edited. Compared by contents,
 * and order-insensitively, because a multi-select yields ids in click order.
 */
function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    const xa = (Array.isArray(a) ? a : []).map(String).sort()
    const xb = (Array.isArray(b) ? b : []).map(String).sort()
    return xa.length === xb.length && xa.every((v, i) => v === xb[i])
  }
  return a === b
}

function sameFilters(a: Filters, b: Filters): boolean {
  const ra = a as Record<string, unknown>
  const rb = b as Record<string, unknown>
  const ka = Object.keys(ra).filter((k) => ra[k] !== undefined).sort()
  const kb = Object.keys(rb).filter((k) => rb[k] !== undefined).sort()
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && sameValue(ra[k], rb[k]))
}

const isDirty = computed(() => !sameFilters(draftFilters(), applied.value))
const hasFilters = computed(
  () =>
    Object.values(draftFilters()).some((v) => v !== undefined) ||
    Object.values(applied.value).some((v) => v !== undefined),
)

function formatDateTime(iso: string | null | undefined): string {
  return iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '—'
}

async function reload(): Promise<void> {
  loading.value = true
  try {
    const page = Math.floor(first.value / perPage.value) + 1
    // The zone travels with both calls, so the day bounds — and the count —
    // are the operator's days.
    const filters = { ...applied.value, tz: browserTimezone() }
    const [res, count] = await Promise.all([
      listScheduleHistory({ page, per_page: perPage.value, ...filters }),
      // Never fatal: the badge falls back to "—" and the pager steps on.
      countScheduleHistory(filters).catch(() => null),
    ])
    items.value = res.data
    total.value = pagerMeta(pageWindow(res), count).total
    perPage.value = res.meta.per_page
    recordTotal.value = count
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to load schedule history.', life: 4000 })
  } finally {
    loading.value = false
  }
}

function onPage(state: PageState): void {
  first.value = state.first
  perPage.value = state.rows
  void reload()
}

function applyFilters(): void {
  applied.value = draftFilters()
  first.value = 0
  void reload()
}

function clearFilters(): void {
  scheduleId.value = null
  siteId.value = null
  audience.value = null
  provider.value = null
  status.value = null
  from.value = ''
  to.value = ''
  search.value = ''
  tagFilterIds.value = []
  applyFilters()
}

onMounted(async () => {
  await Promise.all([
    sitesStore.fetchSites().catch(() => undefined),
    // Never fatal: the filter just offers "All schedules".
    listScheduleHistorySchedules()
      .then((rows) => (schedules.value = rows))
      .catch(() => (schedules.value = [])),
    // Never fatal either: the filter just offers "No tags" and nothing else,
    // and the Tags column still renders what each row carries.
    listReceiverTags()
      .then((rows) => (tagChoices.value = rows))
      .catch(() => (tagChoices.value = [])),
    // Independent of both lookups above, so it no longer waits for them.
    reload(),
  ])
})
</script>

<template>
  <div class="space-y-4">
    <div v-if="!props.embedded" class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold text-gray-900">Schedule History</h2>
        <p class="text-sm text-gray-500">Every address a schedule sent to, skipped or failed on.</p>
      </div>
      <RecordCount label="Schedule sends" :total="recordTotal" :loading="loading" />
    </div>
    <div v-else class="flex justify-end">
      <RecordCount label="Schedule sends" :total="recordTotal" :loading="loading" />
    </div>

    <!-- Filters -->
    <div class="flex flex-wrap items-end gap-2">
      <div>
        <label class="mb-1 block text-xs font-medium text-gray-500">Schedule</label>
        <Select v-model="scheduleId" :options="scheduleOptions" option-label="label" option-value="value" filter class="w-52" />
      </div>
      <div>
        <label class="mb-1 block text-xs font-medium text-gray-500">Site</label>
        <Select v-model="siteId" :options="siteOptions" option-label="label" option-value="value" filter class="w-44" />
      </div>
      <div>
        <label class="mb-1 block text-xs font-medium text-gray-500">List</label>
        <Select v-model="audience" :options="audienceOptions" option-label="label" option-value="value" class="w-48" />
      </div>
      <div>
        <label class="mb-1 block text-xs font-medium text-gray-500">Email config</label>
        <Select v-model="provider" :options="providerOptions" option-label="label" option-value="value" class="w-40" />
      </div>
      <div>
        <label class="mb-1 block text-xs font-medium text-gray-500">Status</label>
        <Select v-model="status" :options="statusOptions" option-label="label" option-value="value" class="w-36" />
      </div>
      <!-- Tags, with "No tags" first. Not a tag: it stands for the recipients
           that carry none, which is the only way to ask "who did this campaign
           reach OUTSIDE the batch I tagged". Newsletter rows are untagged by
           nature — subscribers belong to a site and cannot be tagged.
           Empty is every row, tagged or not. -->
      <div>
        <label class="mb-1 block text-xs font-medium text-gray-500">Tags</label>
        <MultiSelect
          v-model="tagFilterIds"
          :options="tagFilterOptions"
          option-label="name"
          option-value="id"
          display="chip"
          filter
          :max-selected-labels="2"
          selected-items-label="{0} tags"
          placeholder="Any tag"
          class="w-56"
        />
      </div>
      <div>
        <label class="mb-1 block text-xs font-medium text-gray-500">From</label>
        <input
          v-model="from"
          type="datetime-local"
          class="h-10 rounded-md border border-gray-300 px-3 text-sm"
        />
      </div>
      <div>
        <label class="mb-1 block text-xs font-medium text-gray-500">To</label>
        <input
          v-model="to"
          type="datetime-local"
          class="h-10 rounded-md border border-gray-300 px-3 text-sm"
        />
        <!-- The zone, named rather than implied. These rows are read against a
             schedule whose configured time is SERVER time, so "which 19:15?"
             is a real question and this is the answer to it. -->
        <p class="mt-1 text-[11px] text-gray-400">
          {{ filterZone }} — same as the Sent column
        </p>
      </div>
      <div>
        <label class="mb-1 block text-xs font-medium text-gray-500">Email starts with</label>
        <InputText v-model="search" placeholder="e.g. john" class="w-48" @keyup.enter="applyFilters" />
      </div>
      <Button label="Apply" icon="pi pi-filter" size="small" :disabled="!isDirty" :loading="loading" @click="applyFilters" />
      <Button v-if="hasFilters" label="Clear" icon="pi pi-filter-slash" text size="small" @click="clearFilters" />
    </div>

    <!-- Table -->
    <div class="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
      <DataTable :value="items" :loading="loading" striped-rows data-key="id" :pt="{ root: { class: 'text-sm' } }">
        <template #empty>
          <div class="py-10 text-center text-sm text-gray-400">No schedule sends match these filters.</div>
        </template>

        <Column header="Email address">
          <template #body="{ data }: { data: ScheduleSendHistory }">
            <span class="text-gray-900">{{ data.email }}</span>
          </template>
        </Column>
        <Column header="Schedule" :style="{ width: '170px' }">
          <template #body="{ data }: { data: ScheduleSendHistory }">
            <span class="text-gray-700">{{ data.schedule_name || (data.email_schedule_id ? `#${data.email_schedule_id}` : 'deleted') }}</span>
          </template>
        </Column>
        <Column header="Site / template" :style="{ width: '170px' }">
          <template #body="{ data }: { data: ScheduleSendHistory }">
            <span class="text-gray-700">{{ data.site_name ?? `#${data.site_id}` }}</span>
            <!-- The template's NAME, not its key. This printed a capitalised
                 `data.template`, which read "Subscribe" for the Subscription
                 email and "Custom" for a Custom HTML send — the key is an
                 identifier the daily unique index is built on, and it was never
                 wording anybody chose. `template_label` comes from the same
                 catalogue the schedule form and the send path read, so one
                 template is one phrase wherever it is named. -->
            <span class="block text-xs text-gray-400">{{ data.template_label }}</span>
          </template>
        </Column>
        <Column header="List" :style="{ width: '150px' }">
          <template #body="{ data }: { data: ScheduleSendHistory }">
            <span class="text-gray-700">{{ data.audience_label }}</span>
          </template>
        </Column>
        <!--
          The recipient's tags AS THEY STAND NOW, not as they were at send
          time. It is the column that makes the filter beside it checkable: an
          operator who aimed a schedule at one tag can see on the rows
          themselves whether that is who it reached.

          A dash is not "no data": it means the recipient carries no tag — or
          is a newsletter subscriber, which is never taggable — or has since
          been deleted, which takes its tag links with it.
        -->
        <Column header="Tags" :style="{ width: '170px' }">
          <template #body="{ data }: { data: ScheduleSendHistory }">
            <div v-if="data.tags?.length" class="flex flex-wrap gap-1">
              <Tag v-for="t in data.tags" :key="t.id" :value="t.name" severity="secondary" />
            </div>
            <span v-else class="text-xs text-gray-300">—</span>
          </template>
        </Column>
        <Column header="Email config" :style="{ width: '200px' }">
          <template #body="{ data }: { data: ScheduleSendHistory }">
            <span class="text-gray-700">{{ data.credential_label }}</span>
            <span v-if="data.from_address" class="block text-xs text-gray-400">{{ data.from_address }}</span>
          </template>
        </Column>
        <Column header="Status" :style="{ width: '110px' }">
          <template #body="{ data }: { data: ScheduleSendHistory }">
            <Tag :value="data.status" :severity="statusSeverity[data.status]" class="capitalize" />
            <span v-if="data.error" :title="data.error" class="mt-1 block max-w-[10rem] truncate text-xs text-red-600">{{ data.error }}</span>
          </template>
        </Column>
        <Column header="Sent" :style="{ width: '150px' }">
          <template #body="{ data }: { data: ScheduleSendHistory }">
            <span class="text-gray-600">{{ formatDateTime(data.sent_at) }}</span>
          </template>
        </Column>
        <Column header="" :style="{ width: '56px' }">
          <template #body="{ data }: { data: ScheduleSendHistory }">
            <HistoryDeleteButton :label="data.email" :remove="() => deleteScheduleHistory(data.id)" @deleted="reload" />
          </template>
        </Column>
      </DataTable>

      <Paginator
        v-if="total > perPage"
        :first="first"
        :rows="perPage"
        :total-records="total"
        @page="onPage"
      />
    </div>
  </div>
</template>
