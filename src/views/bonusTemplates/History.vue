<script setup lang="ts">
/**
 * Bonus Template send history.
 *
 * One row per address per campaign — which is also the CLAIM that makes
 * delivery once-only. Nobody presses send for this stream, so this is the only
 * place a partial failure is ever visible.
 *
 * Two questions it exists to answer, neither of which any other screen can:
 *
 *   "Why did someone who signed up on roulettingo get mail branded Winpalack?"
 *       → the Brand and Signed up on columns, side by side.
 *   "Why today?"
 *       → Verified at + Due at. Either alone explains nothing.
 *
 * Same shape as the post-verification and warmup histories: a lazy DataTable,
 * filters held as a DRAFT until Apply, and a dedicated COUNT endpoint so the
 * badges never ride on the paginated query.
 */
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import Tag from 'primevue/tag'
import Button from 'primevue/button'
import Message from 'primevue/message'
import { useToast } from 'primevue/usetoast'
import { browserTimezone } from '@/utils/dayFilters'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import RecordCount from '@/components/RecordCount.vue'
import * as api from '@/api/bonusTemplates'
import { pageWindow, pagerMeta } from '@/utils/pagination'
import { useSitesStore } from '@/stores/sitesStore'
import type {
  BonusTemplate,
  BonusTemplateRecipientType,
  BonusTemplateSend,
  BonusTemplateSendStatus,
} from '@shared/types/bonusTemplate'

/**
 * Rendered inside the combined Email History section rather than on its own
 * route.
 *
 * Embedded, the tab already names this log and provides the way back, so the
 * screen drops its own heading and its "Campaigns" button. Everything else —
 * the filters, the paging, the counts, `?template=` — is identical, because
 * this is the SAME component rather than a copy of it. Same arrangement the
 * post-verification history beside it already uses.
 */
const props = withDefaults(defineProps<{ embedded?: boolean }>(), { embedded: false })

const route = useRoute()
const router = useRouter()
const toast = useToast()
const sitesStore = useSitesStore()

const items = ref<BonusTemplateSend[]>([])
const loading = ref(false)
const templates = ref<BonusTemplate[]>([])

// ── Server-side pagination ──────────────────────────────────────────────────
const page = ref(1)
const perPage = ref(50)
const meta = ref<{ total: number; last_page: number } | null>(null)
const totalRecords = computed(() => meta.value?.total ?? 0)
const first = computed(() => (page.value - 1) * perPage.value)

// From the dedicated COUNT endpoint, never from the listing response.
const recordTotal = ref<number | null>(null)
const sentTotal = ref<number | null>(null)
const failedTotal = ref<number | null>(null)
const queuedTotal = ref<number | null>(null)

// ── Filters ─────────────────────────────────────────────────────────────────
// A DRAFT: nothing reaches the API until Apply, so a half-typed address or a
// half-picked range never fires a query.
//
// `?template=` arrives from the campaign list and the editor, so the screen
// opens already scoped to one campaign.
const search = ref('')
const templateId = ref<number | null>(
  route.query.template === undefined ? null : Number(route.query.template),
)
const sourceSiteId = ref<number | null>(null)
const status = ref<BonusTemplateSendStatus | null>(null)
const recipientType = ref<BonusTemplateRecipientType | null>(null)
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

const templateOptions = computed(() => [
  { label: 'All campaigns', value: null as number | null },
  ...templates.value.map((t) => ({ label: t.name, value: t.id as number | null })),
])

const siteOptions = computed(() => [
  { label: 'Any signup site', value: null as number | null },
  ...sitesStore.sites.map((s) => ({ label: s.name, value: s.id as number | null })),
])

const statusOptions: { label: string; value: BonusTemplateSendStatus | null }[] = [
  { label: 'All outcomes', value: null },
  { label: 'Sent', value: 'sent' },
  { label: 'Failed', value: 'failed' },
  { label: 'In flight', value: 'queued' },
]

const typeOptions: { label: string; value: BonusTemplateRecipientType | null }[] = [
  { label: 'Both lists', value: null },
  { label: 'Subscribers', value: 'newsletter' },
  { label: 'Members', value: 'user' },
]

type Filters = Omit<api.BonusTemplateSendFilters, 'page' | 'per_page'>

/** The draft as it WOULD be sent — read from the inputs, not yet committed. */
function draftFilters(): Filters {
  const f: Filters = {}
  const term = search.value.trim()
  if (term !== '') f.search = term
  if (templateId.value !== null) f.bonus_template_id = templateId.value
  if (sourceSiteId.value !== null) f.source_site_id = sourceSiteId.value
  if (status.value !== null) f.status = status.value
  if (recipientType.value !== null) f.recipient_type = recipientType.value
  if (sentFrom.value !== '') f.sent_from = sentFrom.value
  if (sentTo.value !== '') f.sent_to = sentTo.value
  // Always sent, not only alongside a date: the listing and its count share
  // this builder, and a window that moved between the two would make the
  // header disagree with the rows.
  f.tz = browserTimezone()
  return f
}

/**
 * The COMMITTED filters — the only thing the API is ever given.
 *
 * Held apart from the inputs so paging cannot pick up edits that were typed
 * but not applied, which is what happens when every request rebuilds its query
 * from the refs at call time.
 */
const applied = ref<Filters>({})

/** Order-independent compare, so key order can never fake a difference. */
function sameFilters(a: Filters, b: Filters): boolean {
  const ra = a as Record<string, unknown>
  const rb = b as Record<string, unknown>
  const ka = Object.keys(ra).sort()
  const kb = Object.keys(rb).sort()
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && ra[k] === rb[k])
}

const isDirty = computed(() => !sameFilters(draftFilters(), applied.value))

const hasFilters = computed(
  () => Object.keys(draftFilters()).length > 1 || Object.keys(applied.value).length > 1,
)

/** The campaign the screen is currently scoped to, for the heading. */
const scopedTemplate = computed(
  () => templates.value.find((t) => t.id === applied.value.bonus_template_id) ?? null,
)

async function reload(): Promise<void> {
  loading.value = true
  try {
    const [list, count] = await Promise.all([
      api.listBonusTemplateSends({ page: page.value, per_page: perPage.value, ...applied.value }),
      // Never fatal: a failed count must not take the listing down with it.
      api.countBonusTemplateSends(applied.value).catch(() => null),
    ])
    items.value = list.data
    meta.value = pagerMeta(pageWindow(list), count?.total ?? null)
    perPage.value = list.meta.per_page
    recordTotal.value = count?.total ?? null
    sentTotal.value = count?.sent ?? null
    failedTotal.value = count?.failed ?? null
    queuedTotal.value = count?.queued ?? null
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to load the send history.', life: 4000 })
  } finally {
    loading.value = false
  }
}

async function onPage(event: { page: number; rows: number }): Promise<void> {
  page.value = event.page + 1 // PrimeVue is 0-based, Laravel is 1-based
  perPage.value = event.rows
  await reload()
}

async function applyFilters(): Promise<void> {
  applied.value = draftFilters()
  page.value = 1
  await reload()
}

/**
 * Reset the inputs AND commit that reset — a Clear that left the old rows on
 * screen until a second click would read as broken.
 */
async function clearFilters(): Promise<void> {
  search.value = ''
  templateId.value = null
  sourceSiteId.value = null
  status.value = null
  recipientType.value = null
  sentFrom.value = ''
  sentTo.value = ''
  await applyFilters()
}

/**
 * Keep `?template=` saying what the screen is actually showing.
 *
 * It arrives from the campaign list and the editor, and it is also what the tab
 * carries forward: Email History rewrites its query on every tab change
 * (`{ ...route.query, tab }`), so a `template` left behind after the operator
 * cleared or changed the campaign filter would silently re-scope the log the
 * next time they came back to this tab. Mirroring the committed value both ways
 * makes the URL a description of the view rather than of how it was opened —
 * which is also what makes it worth sharing.
 *
 * `replace`, not `push`: narrowing a filter is not a navigation anybody wants to
 * step back through one campaign at a time. Removed rather than set to an empty
 * string, so "all campaigns" leaves no key at all.
 */
watch(templateId, (id) => {
  const current = route.query.template === undefined ? null : Number(route.query.template)
  if (current === id) return

  const query = { ...route.query }
  if (id === null) delete query.template
  else query.template = String(id)

  void router.replace({ query })
})

onMounted(async () => {
  applied.value = draftFilters()
  await Promise.all([
    reload(),
    sitesStore.fetchSites(),
    // Names for the campaign filter. One page is plenty: this is a dropdown,
    // not a listing.
    api
      .listBonusTemplates({ per_page: 100 })
      .then((r) => {
        templates.value = r.data
      })
      .catch(() => undefined),
  ])
})

// ── Delete one row ──────────────────────────────────────────────────────────
// Its own dialog rather than the shared HistoryDeleteButton: here the row is
// the claim on an address, so deleting it has a consequence the shared
// component's wording ("the message is not un-sent") does not cover.
const deleting = ref<BonusTemplateSend | null>(null)
const deleteBusy = ref(false)

async function confirmDelete(): Promise<void> {
  const row = deleting.value
  if (row === null) return
  deleteBusy.value = true
  try {
    await api.deleteBonusTemplateSend(row.id)
    deleting.value = null
    toast.add({ severity: 'success', summary: 'Deleted', detail: 'The record was removed.', life: 2500 })
    await reload()
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not delete that record.', life: 4000 })
  } finally {
    deleteBusy.value = false
  }
}

const STATUS_LABELS: Record<BonusTemplateSendStatus, string> = {
  sent: 'Sent',
  failed: 'Failed',
  queued: 'In flight',
}

const STATUS_SEVERITY: Record<BonusTemplateSendStatus, string> = {
  sent: 'success',
  failed: 'danger',
  queued: 'info',
}

function formatDate(iso: string | null | undefined): string {
  return iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '—'
}
</script>

<template>
  <div class="space-y-4">
    <!-- Header. Hidden when embedded: the tab is the title. -->
    <div v-if="!props.embedded" class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold text-gray-900">
          Bonus campaign history<span v-if="scopedTemplate"> — {{ scopedTemplate.name }}</span>
        </h2>
        <p class="max-w-3xl text-sm text-gray-500">
          One row per address per campaign. Nobody presses send for these, so this log is the only
          place a failure shows up — and the only place to see which site someone actually signed
          up to versus whose brand was on the email.
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <RecordCount label="Attempts" :total="recordTotal" :loading="loading" />
        <RecordCount label="Delivered" :total="sentTotal" :loading="loading" />
        <Button
          label="Campaigns"
          icon="pi pi-arrow-left"
          severity="secondary"
          outlined
          @click="router.push({ name: 'bonus-templates' })"
        />
      </div>
    </div>
    <!-- Embedded in Email History the header above is hidden because the tab is
         the title — and the counts went with it. They belong to the STREAM, not
         to the page the operator happens to be on, so they are restated here on
         their own row, in the same place every other tab puts them.

         The campaign's name goes with them when `?template=` scoped the screen:
         without the heading, nothing else on the page would say the rows are
         one campaign's rather than the whole stream's. -->
    <div v-else class="flex flex-wrap items-center justify-end gap-2">
      <span v-if="scopedTemplate" class="mr-auto text-sm text-gray-500">
        Showing <strong class="text-gray-700">{{ scopedTemplate.name }}</strong> only.
      </span>
      <RecordCount label="Attempts" :total="recordTotal" :loading="loading" />
      <RecordCount label="Delivered" :total="sentTotal" :loading="loading" />
    </div>

    <!-- Failures, stated rather than left to be noticed. Counted over the
         whole filtered set, not the page. -->
    <div
      v-if="failedTotal !== null && failedTotal > 0"
      class="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800"
    >
      <strong>{{ failedTotal }}</strong> of these attempts did not arrive. Filter by
      <strong>Failed</strong> to read the errors — each row carries what the transport said.
    </div>
    <div
      v-if="queuedTotal !== null && queuedTotal > 0"
      class="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800"
    >
      <strong>{{ queuedTotal }}</strong> are in flight — claimed and handed to the queue, not yet
      confirmed sent. They resolve within a few minutes unless the queue is stopped.
    </div>

    <!-- Filters -->
    <div class="flex flex-wrap items-center gap-3">
      <InputText v-model="search" placeholder="Search by email" class="w-56" @keyup.enter="applyFilters" />
      <Select
        v-model="templateId"
        :options="templateOptions"
        option-label="label"
        option-value="value"
        class="w-56"
        placeholder="All campaigns"
      />
      <Select
        v-model="sourceSiteId"
        :options="siteOptions"
        option-label="label"
        option-value="value"
        class="w-48"
        placeholder="Any signup site"
      />
      <Select
        v-model="status"
        :options="statusOptions"
        option-label="label"
        option-value="value"
        class="w-40"
        placeholder="All outcomes"
      />
      <Select
        v-model="recipientType"
        :options="typeOptions"
        option-label="label"
        option-value="value"
        class="w-40"
        placeholder="Both lists"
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
        <label class="text-xs font-medium text-gray-500" for="bt-sent-from">Attempted from</label>
        <input
          id="bt-sent-from"
          v-model="sentFrom"
          type="datetime-local"
          :max="sentTo || undefined"
          class="h-10 rounded-md border border-gray-300 px-3 text-sm"
        />
      </div>
      <div class="flex items-center gap-2">
        <label class="text-xs font-medium text-gray-500" for="bt-sent-to">to</label>
        <input
          id="bt-sent-to"
          v-model="sentTo"
          type="datetime-local"
          :min="sentFrom || undefined"
          class="h-10 rounded-md border border-gray-300 px-3 text-sm"
        />
        <span class="text-[11px] text-gray-400">{{ filterZone }}</span>
      </div>
      <Button label="Apply" icon="pi pi-filter" :disabled="!isDirty" :loading="loading" @click="applyFilters" />
      <Button
        v-if="hasFilters"
        label="Clear"
        icon="pi pi-filter-slash"
        text
        severity="secondary"
        @click="clearFilters"
      />
    </div>

    <div class="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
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
            {{ hasFilters ? 'No sends match these filters.' : 'No bonus campaigns have sent anything yet.' }}
          </div>
        </template>

        <Column field="email" header="Email address">
          <template #body="{ data }: { data: BonusTemplateSend }">
            <span class="text-gray-900">{{ data.email }}</span>
            <!-- The subscriber or member row is gone but the audit row survives
                 it, which is what the denormalised email column is for. -->
            <span v-if="data.recipient_id === null" class="ml-2 text-xs text-gray-400">
              (recipient deleted)
            </span>
            <p class="text-xs text-gray-500">
              {{ data.recipient_type === 'newsletter' ? 'Subscriber' : 'Member' }}
            </p>
          </template>
        </Column>

        <Column header="Campaign" :style="{ width: '180px' }">
          <template #body="{ data }: { data: BonusTemplateSend }">
            <button
              class="text-left text-indigo-700 hover:underline"
              @click="router.push({ name: 'bonus-template-edit', params: { id: data.bonus_template_id } })"
            >
              {{ data.template_name ?? `#${data.bonus_template_id}` }}
            </button>
          </template>
        </Column>

        <!-- The two sites, side by side. For a network-wide campaign they
             differ on most rows, and that is the feature working. -->
        <Column header="Brand" :style="{ width: '130px' }">
          <template #body="{ data }: { data: BonusTemplateSend }">
            <span v-if="data.branding_site" class="text-gray-700">{{ data.branding_site.name }}</span>
            <span v-else class="text-xs text-gray-400">—</span>
          </template>
        </Column>

        <Column header="Signed up on" :style="{ width: '140px' }">
          <template #body="{ data }: { data: BonusTemplateSend }">
            <span v-if="data.source_site" class="text-gray-700">{{ data.source_site.name }}</span>
            <span v-else class="text-xs text-gray-400">Site deleted</span>
          </template>
        </Column>

        <Column header="Outcome" :style="{ width: '240px' }">
          <template #body="{ data }: { data: BonusTemplateSend }">
            <Tag :value="STATUS_LABELS[data.status]" :severity="STATUS_SEVERITY[data.status]" />
            <!-- Truncated server-side; the title carries the rest. -->
            <p v-if="data.error" class="mt-1 max-w-[15rem] truncate text-xs text-red-600" :title="data.error">
              {{ data.error }}
            </p>
            <p
              v-else-if="data.provider_message_id"
              class="mt-1 max-w-[15rem] truncate font-mono text-xs text-gray-400"
              :title="data.provider_message_id"
            >
              {{ data.provider_message_id }}
            </p>
          </template>
        </Column>

        <!-- "Why today" is answered by the pair, never by either alone. -->
        <Column header="Verified / due" :style="{ width: '180px' }">
          <template #body="{ data }: { data: BonusTemplateSend }">
            <p class="text-xs text-gray-600">{{ formatDate(data.anchor_at) }}</p>
            <p class="text-xs text-gray-400">due {{ formatDate(data.due_at) }}</p>
          </template>
        </Column>

        <Column header="Sent at" :style="{ width: '150px' }">
          <template #body="{ data }: { data: BonusTemplateSend }">
            <span class="text-gray-600">{{ formatDate(data.sent_at) }}</span>
          </template>
        </Column>

        <Column header="" :style="{ width: '56px' }">
          <template #body="{ data }: { data: BonusTemplateSend }">
            <Button icon="pi pi-trash" text rounded severity="danger" @click="deleting = data" />
          </template>
        </Column>
      </DataTable>
    </div>

    <!-- The delete that is not just a tidy-up. -->
    <ConfirmDeleteDialog
      :visible="deleting !== null"
      header="Remove this record?"
      confirm-label="Remove"
      :loading="deleteBusy"
      @update:visible="deleting = null"
      @confirm="confirmDelete"
    >
      <div class="space-y-3">
        <p>
          The record for <strong>{{ deleting?.email }}</strong> will be removed. It does not un-send
          anything that has already gone out.
        </p>
        <!-- A Message, not the dialog's `note`: this is the consequence that
             makes the button dangerous, and it has to be read, not skimmed. -->
        <Message severity="warn" :closable="false">
          This record is also what reserves the address. Removing it makes
          <strong>{{ deleting?.email }}</strong> eligible again — if the campaign is still running,
          they will receive it a second time.
        </Message>
      </div>
    </ConfirmDeleteDialog>
  </div>
</template>
