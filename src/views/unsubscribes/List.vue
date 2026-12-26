<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import InputText from 'primevue/inputtext'
import Button from 'primevue/button'
import Tag from 'primevue/tag'
import Paginator, { type PageState } from 'primevue/paginator'
import { useToast } from 'primevue/usetoast'
import { useSitesStore } from '@/stores/sitesStore'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import {
  listUnsubscribes,
  countUnsubscribes,
  exportUnsubscribes,
  deleteUnsubscribe,
  bulkDeleteUnsubscribes,
} from '@/api/unsubscribes'
import RecordCount from '@/components/RecordCount.vue'
import { pageWindow, pagerMeta } from '@/utils/pagination'
import type { Unsubscribe, UnsubscribeType, UnsubscribeFilterType } from '@shared/types/unsubscribe'

const sitesStore = useSitesStore()
const toast = useToast()

const items = ref<Unsubscribe[]>([])
const loading = ref(false)
const total = ref(0)
const perPage = ref(50)
const first = ref(0) // paginator offset

const siteId = ref<number | null>(null)
const type = ref<UnsubscribeFilterType | null>(null)
const search = ref('')

const exporting = ref(false)
const deleting = ref<Unsubscribe | null>(null)
const actionLoading = ref(false)

// Ticked rows. Keyed by `key` (source:id) and NOT by id: the feed unions five
// tables, so id 7 exists in several of them and would tick unrelated people.
const selected = ref<Unsubscribe[]>([])

// Which bulk clear the dialog is confirming: the ticked rows, or everything
// the current filters match.
const bulkMode = ref<'selected' | 'all' | null>(null)

const siteOptions = computed(() => [
  { label: 'All sites', value: null },
  ...sitesStore.sites.map((s) => ({ label: `${s.name} (${s.domain})`, value: s.id })),
])

// `receivers` groups the three credential lists — an operator hunting an
// opt-out thinks "a receiver", not "the SendGrid one".
const typeOptions: { label: string; value: UnsubscribeFilterType | null }[] = [
  { label: 'All', value: null },
  { label: 'Subscription', value: 'subscription' },
  { label: 'Verify', value: 'verify' },
  { label: 'Promotion', value: 'promotion' },
  { label: 'After verification', value: 'promotion_after_verification' },
  { label: 'Bonus (per casino)', value: 'bonus_casino' },
  { label: 'Warmup', value: 'warmup' },
  { label: 'Receivers', value: 'receivers' },
]

// The template or list each opt-out belongs to — its label and tag colour.
const TYPE_LABELS: Record<UnsubscribeType, string> = {
  subscription: 'Subscription',
  promotion: 'Promotion',
  verify: 'Verify',
  promotion_after_verification: 'After verification',
  // Labelled so it cannot be read as one of the global opt-outs above: this
  // one stops a single casino's bonus campaigns and nothing else.
  bonus_casino: 'Bonus · one casino',
  warmup: 'Warmup',
  mailgun_receiver: 'Receivers · Mailgun',
  sendgrid_receiver: 'Receivers · SendGrid',
  unione_receiver: 'Receivers · UniOne',
}

const TYPE_SEVERITY: Record<UnsubscribeType, 'info' | 'warn' | 'secondary' | 'success' | 'contrast' | 'danger'> = {
  subscription: 'info',
  promotion: 'warn',
  verify: 'secondary',
  promotion_after_verification: 'success',
  bonus_casino: 'warn',
  warmup: 'contrast',
  mailgun_receiver: 'danger',
  sendgrid_receiver: 'danger',
  unione_receiver: 'danger',
}

// What clearing this particular row actually does. The three stores undo
// different things, and an operator is entitled to be told which.
function clearEffect(row: Unsubscribe): string {
  switch (row.source) {
    case 'bonus_casino':
      return 'lets that address receive this one casino’s bonus campaigns again — it is the only stream this row ever stopped, and the address may hold other per-casino opt-outs'
    case 'warmup':
      return 'puts the address back on the warmup list, so warmup runs may contact it again'
    case 'mailgun_receiver':
    case 'sendgrid_receiver':
      return 'reactivates the receiver and releases its unsubscribe suppression, so campaigns may contact it again'
    case 'unione_receiver':
      return 'sets the receiver back to active, so UniOne sends may contact it again'
    default:
      return 'lets that address receive this site’s email again — opt-out is global, so every stream resumes'
  }
}

function formatDate(iso: string | null | undefined): string {
  return iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '—'
}

// Total from the dedicated COUNT endpoint — never from the listing response,
// so the paginated query stays free of counting work as this table grows.
const recordTotal = ref<number | null>(null)

// One filter object drives the listing, the count, the export and "clear all
// matching", so the four can never disagree.
function filters() {
  return {
    site_id: siteId.value ?? undefined,
    type: type.value ?? undefined,
    search: search.value.trim() || undefined,
  }
}

async function reload(): Promise<void> {
  loading.value = true
  try {
    const page = Math.floor(first.value / perPage.value) + 1
    const f = filters()
    const [res, count] = await Promise.all([
      listUnsubscribes({ page, ...f }),
      // Never fatal — a failed count must not take the listing down with it.
      countUnsubscribes(f).catch(() => null),
    ])
    items.value = res.data
    // The listing carries no total (simple-paginated); the COUNT sizes the pager.
    total.value = pagerMeta(pageWindow(res), count).total
    perPage.value = res.meta.per_page
    recordTotal.value = count
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to load unsubscribes.', life: 4000 })
  } finally {
    loading.value = false
  }
}

function onPage(state: PageState): void {
  first.value = state.first
  reload()
}

async function doExport(): Promise<void> {
  exporting.value = true
  try {
    await exportUnsubscribes({ site_id: siteId.value ?? undefined, type: type.value ?? undefined })
  } finally {
    exporting.value = false
  }
}

async function confirmDelete(): Promise<void> {
  if (!deleting.value) return
  actionLoading.value = true
  try {
    await deleteUnsubscribe(deleting.value.key)
    toast.add({ severity: 'success', summary: 'Cleared', detail: 'Opt-out removed — the address may be contacted again.', life: 3000 })
    deleting.value = null
    await reload()
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to clear opt-out.', life: 4000 })
  } finally {
    actionLoading.value = false
  }
}

async function confirmBulk(): Promise<void> {
  if (bulkMode.value === null) return
  actionLoading.value = true
  try {
    const cleared =
      bulkMode.value === 'all'
        ? // Filters, not keys: the set can run to thousands, and the server
          // re-runs them so what is cleared is what matches now.
          await bulkDeleteUnsubscribes({ all: true, ...filters() })
        : await bulkDeleteUnsubscribes({ keys: selected.value.map((row) => row.key) })

    toast.add({
      severity: 'success',
      summary: 'Cleared',
      detail: `${cleared} opt-out${cleared === 1 ? '' : 's'} cleared — those addresses may be contacted again.`,
      life: 4000,
    })
    bulkMode.value = null
    selected.value = []
    first.value = 0
    await reload()
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to clear the selected opt-outs.', life: 4000 })
  } finally {
    actionLoading.value = false
  }
}

// Reset to first page whenever a filter changes; debounce the search box.
// Selection is dropped with it: rows the operator can no longer see are rows
// they did not knowingly leave ticked.
let searchTimer: ReturnType<typeof setTimeout> | undefined
watch([siteId, type], () => {
  first.value = 0
  selected.value = []
  reload()
})
watch(search, () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    first.value = 0
    selected.value = []
    reload()
  }, 400)
})

onMounted(async () => {
  /*
   * These two go out together. `siteId` starts as null and the listing never
   * reads the sites list, so nothing here waits on it.
   *
   * ONE deliberate difference from the sequential version: the bare `await
   * sitesStore.fetchSites()` used to sit in front, so a failing `GET /sites`
   * aborted this hook and left the table empty. Now the rows arrive and only
   * the site filter is missing. The rejection still propagates out of
   * `onMounted` exactly as before — the screen simply no longer withholds data
   * it already has because an unrelated dropdown could not be filled.
   */
  await Promise.all([sitesStore.fetchSites(), reload()])
})
</script>

<template>
  <div class="space-y-4">
    <!-- Header -->
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold text-gray-900">Unsubscribes</h2>
        <p class="text-sm text-gray-500">
          Every opt-out on the platform: the four subscriber templates, the warmup list and the
          receiver lists. Clearing a row lets that address be contacted again.
        </p>
      </div>
      <RecordCount label="Total Unsubscribes" :total="recordTotal" :loading="loading" />
    </div>

    <!-- Filters -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <Select v-model="siteId" :options="siteOptions" option-label="label" option-value="value" placeholder="Site" class="w-56" />
        <SelectButton v-model="type" :options="typeOptions" option-label="label" option-value="value" :allow-empty="false" />
        <span class="p-input-icon-left">
          <InputText v-model="search" placeholder="Search email…" class="w-64" />
        </span>
      </div>
      <div class="flex items-center gap-2">
        <Button
          v-if="selected.length > 0"
          :label="`Clear ${selected.length} selected`"
          icon="pi pi-times-circle"
          severity="danger"
          outlined
          size="small"
          @click="bulkMode = 'selected'"
        />
        <Button
          label="Clear all matching"
          icon="pi pi-trash"
          severity="danger"
          text
          size="small"
          :disabled="(recordTotal ?? 0) === 0"
          @click="bulkMode = 'all'"
        />
        <Button label="Export CSV" icon="pi pi-download" outlined size="small" :loading="exporting" :disabled="total === 0" @click="doExport" />
      </div>
    </div>

    <!-- A site filter hides the receiver lists; say so rather than leave the
         operator wondering where they went. -->
    <p v-if="siteId !== null" class="text-xs text-gray-500">
      Receiver lists belong to a sending credential rather than a site, so they are not shown while a
      site is selected. Warmup addresses are listed under the site whose template they last received.
    </p>

    <!-- Table -->
    <div class="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
      <DataTable
        v-model:selection="selected"
        :value="items"
        :loading="loading"
        data-key="key"
        striped-rows
        :pt="{ root: { class: 'text-sm' } }"
      >
        <template #empty>
          <div class="py-10 text-center text-sm text-gray-400">No unsubscribes match these filters.</div>
        </template>

        <Column selection-mode="multiple" :style="{ width: '48px' }" />

        <Column field="email" header="Email address">
          <template #body="{ data }: { data: Unsubscribe }">
            <span class="text-gray-900">{{ data.email }}</span>
          </template>
        </Column>

        <Column header="Template" :style="{ width: '200px' }">
          <template #body="{ data }: { data: Unsubscribe }">
            <Tag :severity="TYPE_SEVERITY[data.type]" :value="TYPE_LABELS[data.type]" />
          </template>
        </Column>

        <Column header="Site" :style="{ width: '200px' }">
          <template #body="{ data }: { data: Unsubscribe }">
            <span v-if="data.site" class="text-gray-700">{{ data.site.name }}</span>
            <span v-else class="text-gray-400" v-tooltip="'This list belongs to a sending credential, not to a site'">
              Global list
            </span>
          </template>
        </Column>

        <Column header="Unsubscribed at" :style="{ width: '200px' }">
          <template #body="{ data }: { data: Unsubscribe }">
            <span class="text-gray-600">{{ formatDate(data.unsubscribed_at) }}</span>
          </template>
        </Column>

        <Column header="Actions" :style="{ width: '110px' }">
          <template #body="{ data }: { data: Unsubscribe }">
            <Button icon="pi pi-times-circle" text severity="danger" size="small" v-tooltip="'Clear opt-out'" @click="deleting = data" />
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

    <!-- Clear one opt-out -->
    <ConfirmDeleteDialog
      :visible="deleting !== null"
      header="Clear opt-out"
      confirm-label="Clear opt-out"
      :loading="actionLoading"
      @update:visible="deleting = null"
      @confirm="confirmDelete"
    >
      Clear the <strong>{{ deleting ? TYPE_LABELS[deleting.type] : '' }}</strong> opt-out for <strong>{{ deleting?.email }}</strong>? This {{ deleting ? clearEffect(deleting) : '' }}.
    </ConfirmDeleteDialog>

    <!-- Clear many -->
    <ConfirmDeleteDialog
      :visible="bulkMode !== null"
      :header="bulkMode === 'all' ? 'Clear every matching opt-out' : 'Clear selected opt-outs'"
      :confirm-label="bulkMode === 'all' ? `Clear all ${recordTotal ?? 0}` : `Clear ${selected.length}`"
      :loading="actionLoading"
      note="This cannot be undone from here. A person who opted out and is then mailed again is a complaint, so clear only opt-outs you know to be mistakes or test data."
      @update:visible="bulkMode = null"
      @confirm="confirmBulk"
    >
      <template v-if="bulkMode === 'all'">
        Clear <strong>all {{ recordTotal ?? 0 }}</strong> opt-outs matching the current filters?
        Every one of those addresses may be contacted again, across whichever list recorded it.
      </template>
      <template v-else>
        Clear the <strong>{{ selected.length }}</strong> selected opt-out{{ selected.length === 1 ? '' : 's' }}?
        Those addresses may be contacted again, across whichever list recorded each one.
      </template>
    </ConfirmDeleteDialog>
  </div>
</template>
