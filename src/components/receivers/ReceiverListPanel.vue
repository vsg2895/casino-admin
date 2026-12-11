<script setup lang="ts">
/**
 * One Custom Receivers list — Mailgun Receivers or Sendgrid Receivers.
 *
 * The two lists are separate tables with identical endpoints, so the screen is
 * this one component and each route passes the list's API client and wording.
 * Nothing here knows which list it is showing.
 *
 * Follows the Newsletters section's shape: lazy DataTable, server-side filters,
 * a dedicated COUNT endpoint for the badge, and a queued import polled through
 * its own row. It is a SEPARATE list from Newsletters and shares none of its
 * state — the sections do not interact.
 *
 * Every row on this list is active and gets mailed. There is no per-receiver
 * on/off: an address is on the list and reached, or it is deleted. The only
 * things that take an address out of a send are the person's own unsubscribe and
 * the shared suppression list — neither of which an admin can set from here,
 * which is why both remain visible as filters.
 *
 * The Tags filter is the SAME control as the schedule form's audience picker,
 * "No tags" option included, from utils/tagSelection — this is the screen an
 * operator checks a tag selection on before pointing a campaign at it, so the
 * two must describe the same set. What a schedule then mails is narrower
 * still: opt-outs, suppressions, the daily claim and its cooldown apply on top.
 *
 * DELETE HERE IS PERMANENT, which is why both confirmations say so. It used to
 * be a soft delete, and the row it left behind still held the unique index on
 * `email`: the importer counted it as a DUPLICATE while this table and its
 * COUNT badge hid it, so clearing the list and re-uploading the same file
 * reported "Receivers 0 / Imported 0 / Duplicates 52". A deleted address is
 * free to be imported again — unless the person had unsubscribed, in which case
 * the backend keeps the opt-out on the suppression list and the next import
 * reports them as Suppressed.
 *
 */
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import DatePicker from 'primevue/datepicker'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import MultiSelect from 'primevue/multiselect'
import Tag from 'primevue/tag'
import { useToast } from 'primevue/usetoast'
import { asLocalDateTime, browserTimezone } from '@/utils/dayFilters'
import type { ReceiverListApi, ReceiverListFilters, ReceiverSentFilter, ReceiverSources } from '@/api/receiverLists'
import RecordCount from '@/components/RecordCount.vue'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import { pageWindow, pagerMeta } from '@/utils/pagination'
import { listReceiverTags } from '@/api/receiverTags'
import { splitTagSelection, withUntaggedOption } from '@/utils/tagSelection'
import type { ReceiverTag } from '@shared/types/receiverTag'
import type { MailgunReceiver, MailgunReceiverImport, ReceiverSourceLabel } from '@shared/types/mailgunReceiver'

const props = defineProps<{
  /** The list's client — `mailgunReceiverList` or `sendgridReceiverList`. */
  api: ReceiverListApi
  title: string
  /** One or two sentences under the title: who mails this list. */
  description: string
  /** Where a credential is pointed at sources, named in the Source hints. */
  credentialsScreen: string
}>()

const api = props.api
const toast = useToast()

const items = ref<MailgunReceiver[]>([])
const loading = ref(false)
const selected = ref<MailgunReceiver[]>([])

// ── Server-side pagination ───────────────────────────────────────────────────
const page = ref(1)
const perPage = ref(50)
const meta = ref<{ total: number; last_page: number } | null>(null)
const totalRecords = computed(() => meta.value?.total ?? 0)
const first = computed(() => (page.value - 1) * perPage.value)
const recordTotal = ref<number | null>(null)

// ── Filters (Apply-driven, matching the other list screens) ──────────────────
const search = ref('')

// Has this address been mailed, and when. Both read `last_sent_at`, the same
// column the "Last sent" table column shows and the reset action clears, so the
// filter can never claim something the row contradicts.
const sent = ref<ReceiverSentFilter | null>(null)
const sentFrom = ref<Date | null>(null)
const sentTo = ref<Date | null>(null)

/**
 * Which list an address came from. Null is "any source".
 *
 * The options come from the server rather than a constant: the labels are
 * whatever an operator typed on an import, and a hardcoded list would go stale
 * the first time someone imports a new file.
 */
const sourceLabel = ref<ReceiverSourceLabel | null>(null)
const sources = ref<ReceiverSources | null>(null)

const sourceOptions = computed(() => {
  const list: { label: string; value: ReceiverSourceLabel | null }[] = [{ label: 'Any source', value: null }]

  // Both options always appear, each with its count — an option that vanishes
  // when its list empties is one an operator cannot plan with.
  for (const row of sources.value?.sources ?? []) {
    list.push({ label: `${row.label} (${row.total})`, value: row.value })
  }

  return list
})

/** The two values, for the forms. The counts belong to the filter, not here. */
const sourceChoices = computed(() =>
  (sources.value?.sources ?? []).map((row) => ({ label: row.label, value: row.value })),
)

/** Enum value → the wording the server gave it, falling back to the raw value. */
function sourceName(value: ReceiverSourceLabel): string {
  return sources.value?.sources.find((row) => row.value === value)?.label ?? value
}

async function loadSources(): Promise<void> {
  // Never fatal: the filter simply offers "Any source" if this fails.
  sources.value = await api.sources().catch(() => null)
}

/**
 * The tag filter, with "No tags" as its first option.
 *
 * Same control and same wording as the schedule form's audience picker, from
 * the same helper — the two have to agree, because this screen is where an
 * operator checks who a schedule filtered by that selection will reach.
 *
 * Empty is every address, tagged or not, exactly as the screen behaved before
 * tags existed.
 */
const tagFilterIds = ref<number[]>([])

/** Loaded once and shared by the filter and the import dialog. */
const tagChoices = ref<ReceiverTag[]>([])
const tagFilterOptions = computed(() => withUntaggedOption(tagChoices.value))

async function loadTags(): Promise<void> {
  try {
    tagChoices.value = await listReceiverTags()
  } catch {
    // Non-fatal: the table and the import still work, they just cannot be
    // filtered or tagged by tag.
    tagChoices.value = []
  }
}

const sentOptions = [
  { label: 'Sent and not sent', value: null },
  { label: 'Sent', value: 'yes' },
  { label: 'Never sent', value: 'no' },
]

/** A date range only means something for addresses that HAVE been sent to. */
const dateRangeDisabled = computed(() => sent.value === 'no')

/**
 * `YYYY-MM-DD` in LOCAL time.
 *
 * Not `toISOString()`: that converts to UTC first, so any timezone behind it
 * would send the previous day and silently shift the whole range by one.
 */
type Filters = Omit<ReceiverListFilters, 'page' | 'per_page'>

function activeFilters(): Filters {
  const f: Filters = {}
  const term = search.value.trim()
  if (term !== '') f.search = term
  if (sent.value !== null) f.sent = sent.value
  if (sourceLabel.value !== null) f.source_label = sourceLabel.value

  // The pseudo option is split back out: real ids narrow by tag, "No tags"
  // travels as its own flag. Neither key is sent when nothing is picked, so an
  // unfiltered listing issues exactly the query it always did.
  const tags = splitTagSelection(tagFilterIds.value)
  if (tags.tagIds.length > 0) f.tag_ids = tags.tagIds
  if (tags.untagged) f.untagged = true

  // Dropped when "Never sent" is selected: those rows have no last-sent date, so
  // sending a range would return nothing and read as a broken filter.
  if (!dateRangeDisabled.value) {
    // Date AND time: these lists are mailed repeatedly, so "sent on the 9th"
    // is most of the list and "sent in the 23:15 run" is the real question.
    if (sentFrom.value) f.last_sent_from = asLocalDateTime(sentFrom.value) ?? undefined
    if (sentTo.value) f.last_sent_to = asLocalDateTime(sentTo.value) ?? undefined
  }

  // Always sent, so the listing and its count endpoint resolve the same window.
  f.tz = browserTimezone()

  return f
}

async function reload(): Promise<void> {
  loading.value = true
  try {
    const [list, count] = await Promise.all([
      api.list({ page: page.value, per_page: perPage.value, ...activeFilters() }),
      // Never fatal: a failed count must not take the listing down with it.
      api.count(activeFilters()).catch(() => null),
    ])
    items.value = list.data
    // The listing carries no total (simple-paginated); the COUNT sizes the pager.
    meta.value = pagerMeta(pageWindow(list), count)
    perPage.value = list.meta.per_page
    recordTotal.value = count
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to load receivers.', life: 4000 })
  } finally {
    loading.value = false
  }
}

async function applyFilters(): Promise<void> {
  page.value = 1
  await reload()
}

async function clearFilters(): Promise<void> {
  search.value = ''
  sent.value = null
  sourceLabel.value = null
  sentFrom.value = null
  sentTo.value = null
  tagFilterIds.value = []
  await applyFilters()
}

async function onPage(e: { page: number; rows: number }): Promise<void> {
  page.value = e.page + 1 // PrimeVue is 0-based, Laravel is 1-based
  perPage.value = e.rows
  await reload()
}

// ── Add / edit ───────────────────────────────────────────────────────────────
const showForm = ref(false)
const editingId = ref<number | null>(null)
const saving = ref(false)
const fieldErrors = ref<Record<string, string>>({})
const form = ref<{ email: string; name: string; source_label: ReceiverSourceLabel }>({ email: '', name: '', source_label: 'our_clients' })

function err(field: string): string {
  return fieldErrors.value[field] ?? ''
}

function openCreate(): void {
  form.value = { email: '', name: '', source_label: 'our_clients' }
  editingId.value = null
  fieldErrors.value = {}
  showForm.value = true
}

function openEdit(r: MailgunReceiver): void {
  form.value = {
    email: r.email,
    name: r.name ?? '',
    source_label: r.source_label,
  }
  editingId.value = r.id
  fieldErrors.value = {}
  showForm.value = true
}

async function save(): Promise<void> {
  fieldErrors.value = {}
  saving.value = true
  try {
    const payload = {
      email: form.value.email.trim(),
      name: form.value.name.trim() || null,
      source_label: form.value.source_label,
    }
    if (editingId.value === null) await api.create(payload)
    else await api.update(editingId.value, payload)
    showForm.value = false
    await reload()
    toast.add({ severity: 'success', summary: 'Saved', life: 2500 })
  } catch (e: unknown) {
    const errors = (e as { response?: { data?: { errors?: Record<string, string[]> } } })?.response?.data?.errors
    if (errors) {
      fieldErrors.value = Object.fromEntries(Object.entries(errors).map(([k, v]) => [k, v[0] ?? '']))
    } else {
      toast.add({ severity: 'error', summary: 'Error', detail: 'Could not save.', life: 4000 })
    }
  } finally {
    saving.value = false
  }
}

/*
 * Delete, asked in OUR dialog rather than window.confirm().
 *
 * The browser's dialog rendered its buttons in the OS language — an English
 * question over "Отменить / OK" — and blocked the page while a bulk delete of
 * hundreds of rows ran, with nothing able to show it was working. Both states
 * now live here: `deleting` for one row, `confirmingBulk` for the selection.
 */
const deleting = ref<MailgunReceiver | null>(null)
const confirmingBulk = ref(false)
const deleteBusy = ref(false)

async function confirmRemove(): Promise<void> {
  const row = deleting.value
  if (row === null) return

  deleteBusy.value = true
  try {
    await api.remove(row.id)
    // Closed only after the call succeeds: a dialog that dismissed itself on
    // click would hide the failure the operator needs to see.
    deleting.value = null
    await reload()
    toast.add({ severity: 'success', summary: 'Deleted', detail: `${row.email} removed.`, life: 2500 })
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not delete that receiver.', life: 4000 })
  } finally {
    deleteBusy.value = false
  }
}

async function confirmBulkDelete(): Promise<void> {
  if (selected.value.length === 0) return

  deleteBusy.value = true
  try {
    const affected = await api.bulkDelete(selected.value.map((r) => r.id))
    selected.value = []
    confirmingBulk.value = false
    await reload()
    toast.add({ severity: 'success', summary: `${affected} deleted`, life: 2500 })
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not delete the selected receivers.', life: 4000 })
  } finally {
    deleteBusy.value = false
  }
}

// ── Import ───────────────────────────────────────────────────────────────────
const showImport = ref(false)
const importFile = ref<File | null>(null)
/**
 * One source for the whole file: ours or somebody else's.
 *
 * A file IS the list in practice, and the reader this import shares with the
 * newsletter importer yields addresses rather than rows, so there is no
 * per-address Source column to read.
 *
 * Starts on `our_clients`, which is both the column's default and what every
 * address already on the list is — so an operator who ignores the control gets
 * the same filing as everything before it.
 */
const importSource = ref<ReceiverSourceLabel>('our_clients')
const importing = ref(false)
const importRow = ref<MailgunReceiverImport | null>(null)
let pollTimer: ReturnType<typeof setInterval> | undefined

function onFile(e: Event): void {
  importFile.value = (e.target as HTMLInputElement).files?.[0] ?? null
}

/*
 * Tags chosen on the upload, applied to EVERY address in the file — including
 * ones already on the list, which is what makes re-uploading a file to label a
 * batch you already hold work. Suppressed addresses are refused at the door
 * and are never tagged.
 */
const importTagIds = ref<number[]>([])

const canImport = computed(() => importFile.value !== null)

async function startImport(): Promise<void> {
  if (!canImport.value || importFile.value === null) return
  importing.value = true
  try {
    const res = await api.importFile(importFile.value, importSource.value, importTagIds.value)
    importRow.value = res.data
    poll(res.data.id)
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Upload failed.', life: 4000 })
    importing.value = false
  }
}

/** Poll the import row until it finishes — real numbers rather than a spinner. */
function poll(id: number): void {
  clearInterval(pollTimer)
  pollTimer = setInterval(async () => {
    try {
      const res = await api.importStatus(id)
      importRow.value = res.data
      if (res.data.finished_at !== null || res.data.status === 'failed') {
        clearInterval(pollTimer)
        importing.value = false
        await reload()
        // A new label becomes selectable immediately rather than only
        // after a page refresh.
        await loadSources()
      }
    } catch {
      clearInterval(pollTimer)
      importing.value = false
    }
  }, 1200)
}

// A poll left running after the view unmounts would keep hitting the API forever.
onBeforeUnmount(() => clearInterval(pollTimer))

function formatDate(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '—'
}

onMounted(async () => {
  // In parallel: the filter's options do not gate the table.
  await Promise.all([reload(), loadSources(), loadTags()])
})
</script>

<template>
  <div class="space-y-4">
    <!-- Header -->
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold text-gray-900">{{ title }}</h2>
        <p class="text-sm text-gray-500">{{ description }}</p>
      </div>
      <div class="flex items-center gap-2">
        <RecordCount :total="recordTotal" label="Receivers" />
        <Button label="Import Excel" icon="pi pi-upload" outlined @click="showImport = true" />
        <Button label="Add receiver" icon="pi pi-plus" @click="openCreate" />
      </div>
    </div>

    <!-- Filters -->
    <div class="flex flex-wrap items-center gap-3">
      <InputText v-model="search" placeholder="Search email or name" class="w-64" @keyup.enter="applyFilters" />
      <Select v-model="sent" :options="sentOptions" option-label="label" option-value="value" class="w-52" />
      <!-- Which list these addresses came from. The options are whatever
           labels imports have used, each with its count, so the filter says
           how much is behind it before it is applied. -->
      <Select
        v-model="sourceLabel"
        :options="sourceOptions"
        option-label="label"
        option-value="value"
        placeholder="Any source"
        class="w-56"
      />
      <!-- Tags, with "No tags" first. Not a tag: it stands for the addresses
           that carry none, which is the only way to see "everyone except the
           batch I just imported". Empty is every address, tagged or not. -->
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
      <DatePicker
        v-model="sentFrom"
        date-format="yy-mm-dd"
        show-time
        hour-format="24"
        show-icon
        show-button-bar
        :disabled="dateRangeDisabled"
        :max-date="sentTo ?? undefined"
        placeholder="Last sent from"
        class="w-56"
      />
      <DatePicker
        v-model="sentTo"
        date-format="yy-mm-dd"
        show-time
        hour-format="24"
        show-icon
        show-button-bar
        :disabled="dateRangeDisabled"
        :min-date="sentFrom ?? undefined"
        placeholder="Last sent to"
        class="w-56"
      />
      <Button label="Apply" icon="pi pi-filter" :loading="loading" @click="applyFilters" />
      <Button label="Clear" icon="pi pi-filter-slash" text severity="secondary" @click="clearFilters" />

      <span v-if="selected.length" class="ml-auto flex items-center gap-2">
        <span class="text-sm text-gray-500">{{ selected.length }} selected</span>
        <Button label="Delete" size="small" outlined severity="danger" @click="confirmingBulk = true" />
      </span>
    </div>

    <!-- Table -->
    <div class="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
      <DataTable
        v-model:selection="selected"
        :value="items"
        :loading="loading"
        lazy
        paginator
        :rows="perPage"
        :first="first"
        :total-records="totalRecords"
        :rows-per-page-options="[25, 50, 100, 200]"
        data-key="id"
        striped-rows
        @page="onPage"
      >
        <template #empty>
          <div class="py-10 text-center text-sm text-gray-400">No receivers match these filters.</div>
        </template>

        <Column selection-mode="multiple" :style="{ width: '44px' }" />

        <Column header="Email" class="font-medium">
          <template #body="{ data }: { data: MailgunReceiver }">
            <span class="text-gray-900">{{ data.email }}</span>
            <span v-if="data.name" class="ml-2 text-xs text-gray-400">{{ data.name }}</span>
          </template>
        </Column>

        <!-- Which list this address came from. Shown rather than left to the
             filter: an operator reading a row needs to know which credential
             would reach it, and "—" is a real answer, not a gap. -->
        <Column header="Source" :style="{ width: '170px' }">
          <template #body="{ data }: { data: MailgunReceiver }">
            <span class="text-sm text-gray-700">{{ sourceName(data.source_label) }}</span>
          </template>
        </Column>


        <!--
          Tags, where the import put them. Shown so an operator can confirm a
          tagged import actually landed before pointing a campaign at it —
          without this the tag is invisible until a schedule mails the wrong
          number of people.
        -->
        <Column header="Tags" :style="{ width: '200px' }">
          <template #body="{ data }: { data: MailgunReceiver }">
            <div v-if="(data.tags ?? []).length" class="flex flex-wrap gap-1">
              <Tag v-for="t in data.tags" :key="t.id" :value="t.name" severity="secondary" />
            </div>
            <span v-else class="text-xs text-gray-300">—</span>
          </template>
        </Column>

        <!-- Unsubscribed is the one state worth interrupting a scan for: those
             rows are excluded from every send and cannot be re-enabled here. -->
        <Column header="" :style="{ width: '140px' }">
          <template #body="{ data }: { data: MailgunReceiver }">
            <Tag v-if="data.unsubscribed_at" value="Unsubscribed" severity="danger" />
          </template>
        </Column>

        <!-- When the address joined the list. Sits before "Last sent" so the two
             dates read left to right in the order they happen. -->
        <Column header="Added" :style="{ width: '160px' }">
          <template #body="{ data }: { data: MailgunReceiver }">
            <span class="text-sm text-gray-600">{{ formatDate(data.created_at) }}</span>
          </template>
        </Column>

        <Column header="Last sent" :style="{ width: '160px' }">
          <template #body="{ data }: { data: MailgunReceiver }">
            <span class="text-sm text-gray-600">{{ formatDate(data.last_sent_at) }}</span>
          </template>
        </Column>

        <Column header="Sent" :style="{ width: '80px' }">
          <template #body="{ data }: { data: MailgunReceiver }">
            <span class="text-sm tabular-nums text-gray-600">{{ data.sent_count }}</span>
          </template>
        </Column>

        <Column header="Actions" :style="{ width: '110px' }">
          <template #body="{ data }: { data: MailgunReceiver }">
            <Button icon="pi pi-pencil" text size="small" @click="openEdit(data)" />
            <Button icon="pi pi-trash" text severity="danger" size="small" @click="deleting = data" />
          </template>
        </Column>
      </DataTable>
    </div>

    <!-- Add / edit -->
    <Dialog v-model:visible="showForm" modal :header="editingId ? 'Edit receiver' : 'Add receiver'" :style="{ width: '460px' }">
      <div class="space-y-4">
        <div>
          <label class="mb-1 block text-xs font-medium text-gray-600">Email</label>
          <InputText v-model="form.email" fluid type="email" />
          <p v-if="err('email')" class="mt-1 text-xs text-red-600">{{ err('email') }}</p>
        </div>
        <div>
          <label class="mb-1 block text-xs font-medium text-gray-600">Name <span class="font-normal text-gray-400">(optional)</span></label>
          <InputText v-model="form.name" fluid />
        </div>
        <div>
          <label class="mb-1 block text-xs font-medium text-gray-600">Source</label>
          <Select v-model="form.source_label" :options="sourceChoices" option-label="label" option-value="value" fluid />
          <p class="mt-1 text-xs text-gray-500">
            Whose list this address belongs to. A credential in {{ credentialsScreen }} can be
            pointed at one source or both.
          </p>
          <p v-if="err('source_label')" class="mt-1 text-xs text-red-600">{{ err('source_label') }}</p>
        </div>
      </div>
      <template #footer>
        <Button label="Cancel" text @click="showForm = false" />
        <Button :label="editingId ? 'Save changes' : 'Add receiver'" icon="pi pi-check" :loading="saving" @click="save" />
      </template>
    </Dialog>

    <!-- Import -->
    <Dialog v-model:visible="showImport" modal header="Import receivers" :style="{ width: '520px' }">
      <div class="space-y-4">
        <p class="text-sm text-gray-700">
          Upload an .xlsx or .csv file with an <strong>Email</strong> column. Duplicates, invalid
          addresses and anyone on the suppression list are skipped and reported.
        </p>
        <div>
          <label class="mb-1 block text-xs font-medium text-gray-600">File</label>
          <input type="file" accept=".xlsx,.csv" class="text-sm" @change="onFile" />
        </div>

        <div>
          <label class="mb-1 block text-xs font-medium text-gray-600">Source</label>
          <Select v-model="importSource" :options="sourceChoices" option-label="label" option-value="value" fluid />
          <p class="mt-1 text-xs text-gray-500">
            Stamped on every address in this file. In {{ credentialsScreen }} you can point a
            credential at one source or both, and it will only mail those.
          </p>
        </div>

        <div>
          <label class="mb-1 block text-xs font-medium text-gray-600">
            Tags <span class="text-gray-400">(optional)</span>
          </label>
          <MultiSelect
            v-model="importTagIds"
            :options="tagChoices"
            option-label="name"
            option-value="id"
            display="chip"
            filter
            placeholder="No tags"
            fluid
          />
          <p class="mt-1 text-xs text-gray-500">
            Applied to every address in this file, including ones already on the list. A schedule
            can then mail just this batch. Create tags under Custom Receivers → Tags.
          </p>
        </div>

        <div v-if="importRow" class="rounded-lg bg-gray-50 p-3 text-sm">
          <p class="font-medium text-gray-800">{{ importRow.status }}</p>
          <div class="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 text-gray-600">
            <span>Rows read</span><span class="tabular-nums">{{ importRow.total }}</span>
            <span>Imported</span><span class="tabular-nums">{{ importRow.imported }}</span>
            <span>Duplicates</span><span class="tabular-nums">{{ importRow.duplicates }}</span>
            <span>Suppressed</span><span class="tabular-nums">{{ importRow.suppressed }}</span>
            <span>Rejected</span><span class="tabular-nums">{{ importRow.rejected }}</span>
          </div>
          <p v-if="importRow.error" class="mt-2 text-xs text-red-600">{{ importRow.error }}</p>
          <details v-if="importRow.rejected_rows" class="mt-2">
            <summary class="cursor-pointer text-xs text-gray-500">Rejected rows</summary>
            <pre class="mt-1 max-h-40 overflow-auto text-xs text-gray-600">{{ importRow.rejected_rows }}</pre>
          </details>
        </div>
      </div>
      <template #footer>
        <Button label="Close" text @click="showImport = false" />
        <Button label="Start import" icon="pi pi-upload" :disabled="!canImport" :loading="importing" @click="startImport" />
      </template>
    </Dialog>

    <!-- Delete one receiver -->
    <ConfirmDeleteDialog
      :visible="deleting !== null"
      header="Delete receiver"
      :loading="deleteBusy"
      note="This cannot be undone. The address can be imported again, but its send history stays."
      @update:visible="deleting = null"
      @confirm="confirmRemove"
    >
      Permanently delete <strong>{{ deleting?.email }}</strong>?
    </ConfirmDeleteDialog>

    <!-- Delete the selection -->
    <ConfirmDeleteDialog
      v-model:visible="confirmingBulk"
      header="Delete selected receivers"
      confirm-label="Delete selected"
      :loading="deleteBusy"
      note="This cannot be undone. The addresses can be imported again, but their send history stays."
      @confirm="confirmBulkDelete"
    >
      Permanently delete <strong>{{ selected.length }}</strong>
      receiver{{ selected.length === 1 ? '' : 's' }}?
    </ConfirmDeleteDialog>
  </div>
</template>
