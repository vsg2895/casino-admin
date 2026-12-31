<script setup lang="ts">
/**
 * Post-verification promotion history — who was mailed after confirming their
 * address, from which site's template, and whether it arrived.
 *
 * Read-only by design: this is the audit trail for a stream that sends with no
 * human pressing anything, so it is the only place a partial failure is ever
 * visible. A row exists for every ATTEMPT — the job never aborts a run on one
 * bad address.
 *
 * Deliberately the same shape as Warmup History: lazy DataTable, server-side
 * filters held as a DRAFT until Apply, and a dedicated COUNT endpoint so the
 * badge never rides on the paginated query.
 *
 * It reads the stream's own log rather than Promotion History. That shared table
 * is what the 24-hour dedup consults, but it has no stream column and merges a
 * campaign send with a post-verification send that reach one address on one day,
 * so it cannot answer the question this screen exists for.
 */
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import Tag from 'primevue/tag'
import Button from 'primevue/button'
import { useToast } from 'primevue/usetoast'
import { browserTimezone } from '@/utils/dayFilters'
import HistoryDeleteButton from '@/components/HistoryDeleteButton.vue'
import * as api from '@/api/verificationPromotion'
import RecordCount from '@/components/RecordCount.vue'
import { pageWindow, pagerMeta } from '@/utils/pagination'
import { useSitesStore } from '@/stores/sitesStore'
import type {
  VerificationPromotionEmail,
  VerificationPromotionHistoryEntry,
  VerificationPromotionSendStatus,
} from '@shared/types/verificationPromotionEmail'

/**
 * Rendered inside the combined Email History section rather than on its own
 * route.
 *
 * Embedded, the tab already names this log and provides the way back, so the
 * screen drops its own heading and "Back" button. Everything else — the
 * filters, the paging, the counts — is identical, because this is the SAME
 * component rather than a copy of it.
 */
const props = withDefaults(defineProps<{ embedded?: boolean }>(), { embedded: false })

const toast = useToast()
const router = useRouter()
const sitesStore = useSitesStore()

const items = ref<VerificationPromotionHistoryEntry[]>([])
const loading = ref(false)

/**
 * The campaigns, for the filter's labels.
 *
 * The ROWS do not need this — each one carries its campaign's name, eager-loaded
 * server-side — so a failed fetch costs the dropdown and nothing else, and is
 * swallowed rather than allowed to take the history down with it.
 */
const templates = ref<VerificationPromotionEmail[]>([])

// ── Server-side pagination ────────────────────────────────────────────────────
// The table is `lazy`: it renders exactly the rows the API returned. Paginating
// client-side would cap the list at whatever one API page contained.
const page = ref(1)
const perPage = ref(50)
const meta = ref<{ total: number; last_page: number } | null>(null)
const totalRecords = computed(() => meta.value?.total ?? 0)
const first = computed(() => (page.value - 1) * perPage.value)

// From the dedicated COUNT endpoint — never from the listing response, which
// only ever describes one page.
const recordTotal = ref<number | null>(null)
const failedTotal = ref<number | null>(null)

// ── Filters ───────────────────────────────────────────────────────────────────
// These inputs are a DRAFT. Nothing reaches the API until Apply is pressed, so a
// half-typed address or a half-picked date range never fires a query.
const search = ref('')
const siteId = ref<number | null>(null)
/**
 * One campaign's sends only.
 *
 * The section held exactly ONE template until 2026-12-28, so "which campaign"
 * was not a question anybody could ask and the log needed no such filter. With
 * several live at once — per country, per free-spin type, at different delays —
 * the Template column says what each row was, and this says "show me only
 * those": the two are one feature, because a column alone stops answering the
 * moment the log runs past its first page.
 */
const templateId = ref<number | null>(null)
const status = ref<VerificationPromotionSendStatus | null>(null)
const sentFrom = ref('')
const sentTo = ref('')

/**
 * The zone the Sent window is read in — the browser's, which is also the zone
 * the table's timestamps are rendered in. Shown on screen so the two are
 * provably the same one: a schedule's configured run time is SERVER time, so
 * "which 19:15?" is a real question whenever one of these rows is compared
 * against the campaign that produced it.
 */
const filterZone = browserTimezone()

const siteOptions = computed(() => [
  { label: 'All sites', value: null },
  ...sitesStore.sites.map((s) => ({ label: s.name, value: s.id as number | null })),
])

/**
 * Oldest first, matching the campaign list and the selector's own tie-break, so
 * the dropdown reads in the order the code resolves. `listVerificationPromotions`
 * already returns them that way; this only prepends the "all" row.
 */
const templateOptions = computed(() => [
  { label: 'All campaigns', value: null as number | null },
  ...templates.value.map((t) => ({ label: t.name, value: t.id as number | null })),
])

const statusOptions: { label: string; value: VerificationPromotionSendStatus | null }[] = [
  { label: 'All outcomes', value: null },
  { label: 'Sent', value: 'success' },
  { label: 'Failed', value: 'failed' },
]

type HistoryFilters = Omit<api.VerificationPromotionHistoryFilters, 'page' | 'per_page'>

/** The draft as it WOULD be sent — read from the inputs, not yet committed. */
function draftFilters(): HistoryFilters {
  const filters: HistoryFilters = {}
  const term = search.value.trim()
  if (term !== '') filters.search = term
  if (siteId.value !== null) filters.site_id = siteId.value
  if (templateId.value !== null) filters.template_id = templateId.value
  if (status.value !== null) filters.status = status.value
  if (sentFrom.value !== '') filters.sent_from = sentFrom.value
  if (sentTo.value !== '') filters.sent_to = sentTo.value
  // Always sent, not only alongside a date: the listing and its count endpoint
  // share this builder, and a window that moved between the two would make the
  // header disagree with the rows.
  filters.tz = browserTimezone()
  return filters
}

/**
 * The COMMITTED filters — the only thing the API is ever given.
 *
 * Held separately from the inputs on purpose: paging must not pick up edits the
 * admin has typed but not applied, which is what would happen if every request
 * rebuilt its query from the refs at call time.
 */
const applied = ref<HistoryFilters>({})

/** Order-independent compare, so key order can never fake a difference. */
function sameFilters(a: HistoryFilters, b: HistoryFilters): boolean {
  const ra = a as Record<string, unknown>
  const rb = b as Record<string, unknown>
  const ka = Object.keys(ra).sort()
  const kb = Object.keys(rb).sort()
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && ra[k] === rb[k])
}

/** Unapplied edits are pending — drives the Apply button's enabled state. */
const isDirty = computed(() => !sameFilters(draftFilters(), applied.value))

/** Clear is offered whenever there is something to clear, drafted or applied. */
const hasFilters = computed(
  () => Object.keys(draftFilters()).length > 0 || Object.keys(applied.value).length > 0,
)

async function reload(): Promise<void> {
  loading.value = true
  try {
    const [list, count] = await Promise.all([
      api.listVerificationPromotionHistory({
        page: page.value,
        per_page: perPage.value,
        ...applied.value,
      }),
      // Never fatal: a failed count must not take the listing down with it.
      api.countVerificationPromotionHistory(applied.value).catch(() => null),
    ])
    items.value = list.data
    // The listing carries no total (simple-paginated); the COUNT sizes the pager.
    meta.value = pagerMeta(pageWindow(list), count?.total ?? null)
    perPage.value = list.meta.per_page
    recordTotal.value = count?.total ?? null
    failedTotal.value = count?.failed ?? null
  } catch {
    toast.add({
      severity: 'error',
      summary: 'Error',
      detail: 'Failed to load the send history.',
      life: 4000,
    })
  } finally {
    loading.value = false
  }
}

async function onPage(event: { page: number; rows: number }): Promise<void> {
  page.value = event.page + 1 // PrimeVue is 0-based, Laravel is 1-based
  perPage.value = event.rows
  await reload()
}

/** Commit the draft and reload from page 1. */
async function applyFilters(): Promise<void> {
  applied.value = draftFilters()
  page.value = 1
  await reload()
}

/**
 * Reset the inputs AND commit that reset.
 *
 * Clearing applies straight away: a Clear that left the old results on screen
 * until a second click would read as broken.
 */
async function clearFilters(): Promise<void> {
  search.value = ''
  siteId.value = null
  templateId.value = null
  status.value = null
  sentFrom.value = ''
  sentTo.value = ''
  await applyFilters()
}

function formatDate(iso: string | null | undefined): string {
  return iso
    ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'medium' })
    : '—'
}

/**
 * The row's own delay, in the largest unit it divides into cleanly.
 *
 * Read from the ROW, not from the campaign — the campaign's delay is a setting
 * an operator may change, and this is a record of what actually happened. The
 * exact-division rule keeps "3 days" from becoming "4320 minutes" without ever
 * rounding 90 minutes into a misleading "1 hour".
 */
function formatDelay(minutes: number): string {
  if (minutes <= 0) return 'immediately'
  if (minutes % 1440 === 0) {
    const days = minutes / 1440
    return `${days} day${days === 1 ? '' : 's'}`
  }
  if (minutes % 60 === 0) {
    const hours = minutes / 60
    return `${hours} hour${hours === 1 ? '' : 's'}`
  }
  return `${minutes} min`
}

onMounted(async () => {
  await Promise.all([
    reload(),
    sitesStore.fetchSites(),
    // Names for the campaign filter only — see `templates` for why this one is
    // allowed to fail quietly.
    api
      .listVerificationPromotions()
      .then((rows) => {
        templates.value = rows
      })
      .catch(() => undefined),
  ])
})
/**
 * Deleting one history row, wrapped for the template.
 *
 * The template cannot call `api.deleteVerificationPromotionHistory()` directly. `api` is a
 * NAMESPACE import, and the SFC compiler treats a namespace binding used in a
 * template as a possible ref — so it emits an unwrap and the type-checker then
 * looks for `.value` on a module object:
 *
 *     Property 'value' does not exist on type 'typeof import(".../api/...")'
 *
 * A plain function declared in `<script setup>` is never unwrapped, so routing
 * the call through one keeps the namespace import for script code (where it
 * reads well) and gives the template something it can type.
 *
 * This surfaced only in the production Docker build: that image resolves
 * `vue-tsc` fresh, and the newer build classifies the binding differently from
 * the version in the local node_modules. See admin/README for the lockfile that
 * stops local and CI disagreeing about a toolchain version again.
 */
const removeHistoryRow = (id: number) => api.deleteVerificationPromotionHistory(id)
</script>

<template>
  <div class="space-y-4">
    <!-- Header. Hidden when embedded: the tab is the title. -->
    <div v-if="!props.embedded" class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold text-gray-900">Post-verification history</h2>
        <p class="text-sm text-gray-500">
          Every promotion sent after a subscriber confirmed their address: who it went to, which
          site's template was used, and whether it arrived. Nobody presses send for this stream,
          so this log is the only place a failure shows up.
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <RecordCount label="Total Sends" :total="recordTotal" :loading="loading" />
        <Button
          label="Back to settings"
          icon="pi pi-arrow-left"
          severity="secondary"
          outlined
          @click="router.push({ name: 'promotion-after-verification' })"
        />
      </div>
    </div>
    <!-- Embedded in Email History, the header above is hidden because the tab
         is the title — and the count went with it. The total belongs to the
         STREAM, not to the page the operator happens to be on, so it is
         restated here on its own row. Same component, same number, same
         placement as the Schedules, SMS and UniOne tabs beside it. -->
    <div v-else class="flex justify-end">
      <RecordCount label="Total Sends" :total="recordTotal" :loading="loading" />
    </div>

    <!-- Failures, stated rather than left to be noticed. Counted over the whole
         filtered set, not the page. -->
    <div
      v-if="failedTotal !== null && failedTotal > 0"
      class="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800"
    >
      <strong>{{ failedTotal }}</strong> of these attempts did not arrive. Filter by
      <strong>Failed</strong> to read the errors — each row carries what the transport said.
    </div>

    <!-- Filters -->
    <div class="flex flex-wrap items-center gap-3">
      <InputText
        v-model="search"
        placeholder="Search by email"
        class="w-64"
        @keyup.enter="applyFilters"
      />
      <Select
        v-model="siteId"
        :options="siteOptions"
        option-label="label"
        option-value="value"
        class="w-52"
        placeholder="All sites"
      />
      <Select
        v-model="templateId"
        :options="templateOptions"
        option-label="label"
        option-value="value"
        class="w-56"
        placeholder="All campaigns"
      />
      <Select
        v-model="status"
        :options="statusOptions"
        option-label="label"
        option-value="value"
        class="w-44"
        placeholder="All outcomes"
      />
      <!-- Native datetime inputs rather than a PrimeVue DatePicker: they emit
           exactly the `YYYY-MM-DDTHH:mm` the API expects, with no parsing or
           locale round-trip in between. The time matters — a busy list sends
           many times a day, so a whole day narrows little — and the value goes
           as typed, in the operator's own zone, which is where the server
           places the boundary (App\Support\DayWindow). `max`/`min` cross-bind
           the two so the range cannot be inverted into a query that can never
           match. -->
      <div class="flex items-center gap-2">
        <label class="text-xs font-medium text-gray-500" for="vp-sent-from">Sent from</label>
        <input
          id="vp-sent-from"
          v-model="sentFrom"
          type="datetime-local"
          :max="sentTo || undefined"
          class="h-10 rounded-md border border-gray-300 px-3 text-sm"
        />
      </div>
      <div class="flex items-center gap-2">
        <label class="text-xs font-medium text-gray-500" for="vp-sent-to">to</label>
        <input
          id="vp-sent-to"
          v-model="sentTo"
          type="datetime-local"
          :min="sentFrom || undefined"
          class="h-10 rounded-md border border-gray-300 px-3 text-sm"
        />
        <span class="text-[11px] text-gray-400">{{ filterZone }}</span>
      </div>
      <!-- Apply is the ONLY thing that commits the draft. Disabled while the
           inputs match what is already on screen, so it cannot fire a redundant
           identical query. -->
      <Button
        label="Apply"
        icon="pi pi-filter"
        :disabled="!isDirty"
        :loading="loading"
        @click="applyFilters"
      />
      <Button
        v-if="hasFilters"
        label="Clear"
        icon="pi pi-filter-slash"
        text
        severity="secondary"
        @click="clearFilters"
      />
    </div>

    <div class="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
      <DataTable
        :value="items"
        :loading="loading"
        data-key="id"
        striped-rows
        lazy
        paginator
        :rows="perPage"
        :first="first"
        :total-records="totalRecords"
        :rows-per-page-options="[20, 50, 100, 200]"
        current-page-report-template="{first}–{last} of {totalRecords}"
        paginator-template="FirstPageLink PrevPageLink PageLinks NextPageLink LastPageLink RowsPerPageDropdown CurrentPageReport"
        :pt="{ root: { class: 'text-sm' } }"
        @page="onPage"
      >
        <template #empty>
          <div class="py-10 text-center text-sm text-gray-400">
            {{
              hasFilters
                ? 'No sends match these filters.'
                : 'No post-verification promotions have been sent yet.'
            }}
          </div>
        </template>

        <Column field="email" header="Email address">
          <template #body="{ data }: { data: VerificationPromotionHistoryEntry }">
            <span class="text-gray-900">{{ data.email }}</span>
            <!-- The subscriber row is gone but the audit row survives it, which
                 is exactly what the denormalised email column is for. -->
            <span v-if="data.newsletter_id === null" class="ml-2 text-xs text-gray-400">
              (subscriber deleted)
            </span>
          </template>
        </Column>

        <Column header="Site" :style="{ width: '220px' }">
          <template #body="{ data }: { data: VerificationPromotionHistoryEntry }">
            <span v-if="data.site" class="text-gray-700">{{ data.site.name }}</span>
            <span v-else class="text-xs text-gray-400">Site deleted</span>
          </template>
        </Column>

        <!--
          WHICH CAMPAIGN SENT THIS.
          Between the site and the outcome because that is the reading order of
          the row: who, under which brand, from which campaign, and how it went.
          Shaped after the Campaign column on Bonus campaign history, since the
          two logs now answer the same question about two streams.
        -->
        <Column header="Template" :style="{ width: '200px' }">
          <template #body="{ data }: { data: VerificationPromotionHistoryEntry }">
            <!-- Linked, because "which campaign" is almost always followed by
                 "and what did it say". -->
            <button
              v-if="data.template"
              class="text-left text-indigo-700 hover:underline"
              @click="
                router.push({
                  name: 'promotion-after-verification-edit',
                  params: { id: data.template.id },
                })
              "
            >
              {{ data.template.name }}
            </button>
            <!-- The campaign is gone but the send still happened: the FK nulls
                 rather than cascades precisely so this row survives it. The id
                 is still on the row, so say that rather than nothing. -->
            <span v-else-if="data.template_id !== null" class="text-xs text-gray-400">
              #{{ data.template_id }} (deleted)
            </span>
            <!-- Sent before the section had more than one template, so there is
                 nothing to name. -->
            <span v-else class="text-xs text-gray-400">—</span>
            <p v-if="data.delay_minutes !== null" class="text-xs text-gray-500">
              {{ formatDelay(data.delay_minutes) }} after verifying
            </p>
          </template>
        </Column>

        <Column header="Outcome" :style="{ width: '260px' }">
          <template #body="{ data }: { data: VerificationPromotionHistoryEntry }">
            <Tag
              :value="data.status === 'success' ? 'Sent' : 'Failed'"
              :severity="data.status === 'success' ? 'success' : 'danger'"
            />
            <!-- Truncated server-side; the title carries the rest. -->
            <p
              v-if="data.error"
              class="mt-1 max-w-[16rem] truncate text-xs text-red-600"
              :title="data.error"
            >
              {{ data.error }}
            </p>
          </template>
        </Column>

        <Column header="Sent at" :style="{ width: '200px' }">
          <template #body="{ data }: { data: VerificationPromotionHistoryEntry }">
            <span class="text-gray-600">{{ formatDate(data.sent_at) }}</span>
          </template>
        </Column>
            <!-- One row at a time. Clearing a log is `histories:clear` on the server,
           which reports what it is about to take. -->
      <Column header="" :style="{ width: '56px' }">
        <template #body="{ data }">
          <HistoryDeleteButton
            :label="data.email"
            :remove="() => removeHistoryRow(data.id)"
            @deleted="reload"
          />
        </template>
      </Column>
</DataTable>
    </div>
  </div>
</template>
