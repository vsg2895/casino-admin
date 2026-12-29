<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import ToggleSwitch from 'primevue/toggleswitch'
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import Dialog from 'primevue/dialog'
import { useToast } from 'primevue/usetoast'
import axios from 'axios'
import { useNewsletterStore } from '@/stores/newsletterStore'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import { useSitesStore } from '@/stores/sitesStore'
import { exportNewsletters, importNewsletters, getImportStatus, countNewsletters } from '@/api/newsletter'
import { pagerMeta } from '@/utils/pagination'
import { isAttributable, placeFlag, placeLabel, sourceLabel, sourceNote } from '@/utils/signupOrigin'
// The declared country is a bare code with no origin behind it, so it needs
// the flag helper directly rather than signupOrigin's placeFlag, which reads
// `country_code` — the OBSERVED column — off the row.
import { countryFlag } from '@/utils/country'
import DeviceCell from '@/components/DeviceCell.vue'
import RecordCount from '@/components/RecordCount.vue'
import type { Newsletter, NewsletterDeviceFilter } from '@shared/types/newsletter'
import type { NewsletterImportProgress } from '@shared/types/newsletterImport'

type View = 'active' | 'trash'

const store = useNewsletterStore()
const sitesStore = useSitesStore()
const toast = useToast()

/*
 * WHICH WEBSITE THE SCREEN IS LOOKING AT.
 *
 * One picker, two jobs, as it always was: it is the Add form's target and the
 * list's scope. `ALL_SITES` is the new third state, and it is a SENTINEL, not
 * a site id — the admin API reads an absent `site_id` as "every site"
 * (NewsletterController::filtered), so the listing, the count and the export
 * only have to omit the parameter.
 *
 * Zero rather than null, because PrimeVue's Select renders its PLACEHOLDER for
 * an empty model value: with null, picking "All Websites" would read back as
 * though nothing had been chosen at all.
 *
 * Everything that needs a real site reads `scopedSiteId`, which is null under
 * "All Websites" — so a sentinel can never be written to a row as a site_id.
 */
const ALL_SITES = 0
const siteId = ref<number | null>(null)
/** The chosen site, or null when the scope is every website. */
const scopedSiteId = computed<number | null>(() =>
  siteId.value && siteId.value !== ALL_SITES ? siteId.value : null,
)
/** True while the screen spans every website rather than one. */
const everySite = computed(() => siteId.value === ALL_SITES)

const view = ref<View>('active')
const isTrash = computed(() => view.value === 'trash')
const viewOptions: { label: string; value: View }[] = [
  { label: 'Active', value: 'active' },
  { label: 'Trash', value: 'trash' },
]

// Verification filter. Tri-state, so null must mean "all" — sending `false`
// for the unfiltered case would silently narrow the list to unverified only.
type VerifiedFilter = boolean | null
const verifiedFilter = ref<VerifiedFilter>(null)

/**
 * THE AUDIENCE FILTERS — three questions this screen could show but not ask.
 *
 *  - `countryMismatch`: the rows whose GEOLOCATED country and DECLARED country
 *    disagree. The two columns are two different kinds of fact (one from the
 *    signup address, one from the form), and the row where they differ is the
 *    one a campaign targeted by country will get wrong.
 *  - `device`: what the person signed up on. Recorded on every signup since
 *    the device block shipped, never filterable until now.
 *  - `uniqueEmails`: one row per ADDRESS rather than per (site, address), so
 *    the list answers "how many different people" instead of "how many
 *    subscriptions".
 */
const countryMismatch = ref(false)
const uniqueEmails = ref(false)
const device = ref<NewsletterDeviceFilter | null>(null)

const DEVICE_OPTIONS: Array<{ value: NewsletterDeviceFilter; label: string }> = [
  { value: 'mobile', label: 'Mobile' },
  { value: 'desktop', label: 'Desktop' },
  { value: 'tablet', label: 'Tablet' },
  { value: 'unknown', label: 'Unknown' },
]
const verifiedOptions: { label: string; value: VerifiedFilter }[] = [
  { label: 'All', value: null },
  { label: 'Verified', value: true },
  { label: 'Unverified', value: false },
]

/*
 * Email search.
 *
 * `search` is what the box holds; `appliedSearch` is what has actually been
 * sent. They are separate because the request is debounced: typing "kate" must
 * not fire five listings and five counts, and the two numbers on screen must
 * always describe the same request.
 *
 * The server treats a plain term as a PREFIX and a term starting with `@` as a
 * domain match anywhere in the address — see NewsletterController. The hint
 * under the box says so, because a search that silently finds nothing is worse
 * than one that explains its own shape.
 */
const search = ref('')
const appliedSearch = ref('')
const SEARCH_DEBOUNCE_MS = 350
let searchTimer: ReturnType<typeof setTimeout> | undefined

const email = ref('')
const adding = ref(false)
const exporting = ref(false)
const importing = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
const pendingFile = ref<File | null>(null)
const showImportModal = ref(false)
const importVerified = ref(false)

const selected = ref<Newsletter[]>([])
const selectedIds = computed(() => selected.value.map((n) => n.id))

// "All Websites" leads the list: the picker is read top-down, and the widest
// scope is the one an admin reaches for when they do not know which site an
// address belongs to — which is the whole point of searching across all of them.
const siteOptions = computed(() => [
  { label: 'All Websites', value: ALL_SITES },
  ...sitesStore.sites.map((s) => ({ label: `${s.name} (${s.domain})`, value: s.id })),
])
const currentSiteLabel = computed(() =>
  everySite.value
    ? 'all websites'
    : (sitesStore.sites.find((s) => s.id === siteId.value)?.name ?? 'this site'),
)

function formatDate(iso: string | null | undefined): string {
  return iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '—'
}

// ── Server-side pagination ────────────────────────────────────────────────────
// The table is `lazy`: it renders exactly the rows the API returned and asks us
// for the next page. Paginating client-side instead would silently cap the list
// at whatever one API page contained — 50 rows looking like a complete list of
// three pages, however many subscribers actually exist.
const page = ref(1)
const perPage = ref(50)
const first = computed(() => (page.value - 1) * perPage.value)

// Total from the dedicated COUNT endpoint — never from the listing response,
// so the paginated query stays free of counting work as the list grows.
const recordTotal = ref<number | null>(null)

// The listing carries no total (it is simple-paginated), so the same COUNT also
// sizes the paginator.
const pager = computed(() => pagerMeta(store.pageInfo, recordTotal.value))
const totalRecords = computed(() => pager.value.total)

// One definition of "what is the admin looking at", shared by the listing and
// the count so the badge can never disagree with the rows on screen.
function activeFilters(): {
  site_id?: number
  trashed: boolean
  verified?: boolean
  search?: string
  country_mismatch?: boolean
  device?: NewsletterDeviceFilter
  unique_emails?: boolean
} {
  return {
    // Omitted under "All Websites" — an absent site_id is what makes the
    // server search every site's subscribers rather than one site's.
    site_id: scopedSiteId.value ?? undefined,
    trashed: isTrash.value,
    // Omitted entirely when null, so the server sees no ?verified at all.
    ...(verifiedFilter.value === null ? {} : { verified: verifiedFilter.value }),
    // Same rule: an empty box sends no ?search, rather than an empty one.
    ...(appliedSearch.value === '' ? {} : { search: appliedSearch.value }),
    // Each omitted entirely when off, so the server sees no parameter at all
    // rather than a falsy one.
    ...(countryMismatch.value ? { country_mismatch: true } : {}),
    ...(device.value === null ? {} : { device: device.value }),
    ...(uniqueEmails.value ? { unique_emails: true } : {}),
  }
}

function fetchPage(): Promise<void> {
  return store.fetchNewsletters({
    page: page.value,
    per_page: perPage.value,
    ...activeFilters(),
  })
}

// Same filters as the listing, issued independently and concurrently.
// Never fatal — a failed count must not take the listing down with it.
async function fetchCount(): Promise<void> {
  try {
    recordTotal.value = await countNewsletters(activeFilters())
  } catch {
    recordTotal.value = null
  }
}

async function reload(): Promise<void> {
  await Promise.all([fetchPage(), fetchCount()])

  // A bulk delete can leave the current page past the end of the list. Step
  // back to the last real page rather than showing an empty table.
  const lastPage = pager.value.last_page
  if (page.value > lastPage) {
    page.value = lastPage
    await fetchPage()
  }
}

async function onPage(event: { page: number; rows: number }): Promise<void> {
  page.value = event.page + 1 // PrimeVue is 0-based, Laravel is 1-based
  perPage.value = event.rows
  selected.value = [] // selection is per page — never carry it across
  await reload()
}

// Any filter change restarts at page one; staying on page 40 of a list that no
// longer has 40 pages would render an empty table.
async function reloadFromFirstPage(): Promise<void> {
  page.value = 1
  await reload()
}

/** Apply what is in the box, from page one. Cancels any pending debounce. */
async function applySearch(): Promise<void> {
  clearTimeout(searchTimer)
  const term = search.value.trim()

  // Nothing to do if the applied term has not actually changed — pressing Enter
  // on an unchanged box should not re-issue two requests.
  if (term === appliedSearch.value) return

  appliedSearch.value = term
  selected.value = []
  await reloadFromFirstPage()
}

function onSearchInput(): void {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => void applySearch(), SEARCH_DEBOUNCE_MS)
}

function clearSearch(): void {
  search.value = ''
  void applySearch()
}

// A subscriber belongs to exactly one site, so this reads `scopedSiteId` and
// not the picker: under "All Websites" there is no site to add them to, and
// the button says so rather than guessing one.
async function add(): Promise<void> {
  const site = scopedSiteId.value
  if (!site || !email.value.trim()) return
  adding.value = true
  try {
    await store.add({ site_id: site, email: email.value.trim() })
    email.value = ''
    toast.add({ severity: 'success', summary: 'Added', detail: 'Subscriber added.', life: 2500 })
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to add subscriber.', life: 4000 })
  } finally {
    adding.value = false
  }
}

async function doExport(): Promise<void> {
  exporting.value = true
  try {
    // Follows the scope: one site, or — under "All Websites" — every one of
    // them, in which case the CSV carries a Website column so the rows can
    // still be told apart.
    await exportNewsletters(scopedSiteId.value ?? undefined)
  } finally {
    exporting.value = false
  }
}

// ── Excel / CSV import ────────────────────────────────────────────────────────
function triggerImport(): void {
  if (!scopedSiteId.value) {
    toast.add({
      severity: 'warn',
      summary: 'Pick a site',
      detail: 'Choose one website to import subscribers into — an imported address has to belong somewhere.',
      life: 4000,
    })
    return
  }
  fileInput.value?.click()
}

// A file was picked → stage it and ask whether to import as verified before sending.
function onFileSelected(e: Event): void {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = '' // allow re-picking the same file
  if (!file || !scopedSiteId.value) return

  pendingFile.value = file
  importVerified.value = false // default: import as unverified
  showImportModal.value = true
}

// The import runs on the queue, so the upload call only tells us it was
// accepted. Progress is polled until the job reports itself finished.
const importProgress = ref<NewsletterImportProgress | null>(null)
const IMPORT_POLL_MS = 1500
const IMPORT_POLL_TIMEOUT_MS = 15 * 60 * 1000

async function runImport(): Promise<void> {
  const site = scopedSiteId.value
  if (!pendingFile.value || !site) return

  importing.value = true
  importProgress.value = null
  try {
    const queued = await importNewsletters(site, pendingFile.value, importVerified.value)
    importProgress.value = queued

    // A synchronous queue finishes before the response comes back; otherwise poll.
    const result = queued.finished ? queued : await waitForImport(queued.import_id)

    toast.add({
      severity: result.status === 'failed' ? 'error' : 'success',
      summary: result.status === 'failed' ? 'Import failed' : 'Import complete',
      detail: result.message,
      life: result.status === 'failed' ? 8000 : 5000,
    })

    closeImportModal()
    // Newest-first ordering puts the freshly imported rows on page one.
    await reloadFromFirstPage()
  } catch (err: unknown) {
    const detail =
      axios.isAxiosError(err)
        ? ((err.response?.data as { message?: string } | undefined)?.message ?? 'Import failed. Check the file and try again.')
        : err instanceof Error
          ? err.message
          : 'Import failed. Check the file and try again.'
    toast.add({ severity: 'error', summary: 'Import failed', detail, life: 8000 })
  } finally {
    importing.value = false
  }
}

// Poll until the job finishes. The deadline only stops the polling — the import
// itself keeps running on the worker regardless.
async function waitForImport(importId: number): Promise<NewsletterImportProgress> {
  const deadline = Date.now() + IMPORT_POLL_TIMEOUT_MS

  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, IMPORT_POLL_MS))
    const status = await getImportStatus(importId)
    importProgress.value = status

    if (status.finished) return status
  }

  throw new Error('The import is still running. Reopen this page shortly to see the result.')
}

function closeImportModal(): void {
  showImportModal.value = false
  pendingFile.value = null
  importProgress.value = null
}

// ── Dialog state ────────────────────────────────────────────────────────────
const deletingOne = ref<Newsletter | null>(null) // active: soft delete
const showBulkDelete = ref(false)
const showAllDelete = ref(false)
const forcingOne = ref<Newsletter | null>(null) // trash: permanent delete
const showBulkForce = ref(false)
const actionLoading = ref(false)

async function run(fn: () => Promise<void>): Promise<void> {
  actionLoading.value = true
  try {
    await fn()
    await reload()
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Action failed. Please try again.', life: 4000 })
  } finally {
    actionLoading.value = false
  }
}

function notify(detail: string): void {
  toast.add({ severity: 'success', summary: 'Done', detail, life: 2500 })
}

// Active view — soft delete
function confirmDeleteOne(): Promise<void> {
  return run(async () => {
    if (!deletingOne.value) return
    await store.remove(deletingOne.value.id)
    deletingOne.value = null
    selected.value = []
    notify('Subscriber moved to trash.')
  })
}

function confirmDeleteSelected(): Promise<void> {
  return run(async () => {
    const n = await store.removeMany(selectedIds.value)
    selected.value = []
    showBulkDelete.value = false
    notify(`${n} subscriber(s) moved to trash.`)
  })
}

/*
 * "Delete all" ignores the search — it always targets every subscriber on the
 * site. Rather than quietly doing something wider than the screen suggests, the
 * button is disabled while a search is active and says why.
 */
const searchBlocksDeleteAll = computed(() => appliedSearch.value !== '')

/*
 * "Delete all" is a PER-SITE action and stays one. With every website in
 * scope the same button would offer to trash every subscriber on the network
 * in a single press; the endpoint would carry it out, since an absent site_id
 * means "all" there too. The screen declines to ask the question.
 */
const scopeBlocksDeleteAll = computed(() => everySite.value)

function confirmDeleteAll(): Promise<void> {
  return run(async () => {
    // Belt and braces: never send this one unscoped, whatever the button did.
    const site = scopedSiteId.value
    if (!site) return
    const n = await store.removeAll(site)
    selected.value = []
    showAllDelete.value = false
    notify(`${n} subscriber(s) moved to trash.`)
  })
}

// Trash view — restore (immediate) + permanent delete (confirmed)
function restoreOne(n: Newsletter): Promise<void> {
  return run(async () => {
    await store.restore(n.id)
    selected.value = []
    notify('Subscriber restored.')
  })
}

function restoreSelected(): Promise<void> {
  return run(async () => {
    const n = await store.restoreMany(selectedIds.value)
    selected.value = []
    notify(`${n} subscriber(s) restored.`)
  })
}

function confirmForceOne(): Promise<void> {
  return run(async () => {
    if (!forcingOne.value) return
    await store.forceDelete(forcingOne.value.id)
    forcingOne.value = null
    selected.value = []
    notify('Subscriber permanently deleted.')
  })
}

function confirmForceSelected(): Promise<void> {
  return run(async () => {
    const n = await store.forceDeleteMany(selectedIds.value)
    selected.value = []
    showBulkForce.value = false
    notify(`${n} subscriber(s) permanently deleted.`)
  })
}

watch([siteId, view, verifiedFilter, countryMismatch, device, uniqueEmails], async () => {
  selected.value = []
  await reloadFromFirstPage()
})

onBeforeUnmount(() => clearTimeout(searchTimer))

onMounted(async () => {
  await sitesStore.fetchSites()
  siteId.value = sitesStore.sites[0]?.id ?? null
  await reload()
})
</script>

<template>
  <div class="space-y-8">
    <section v-if="!isTrash">
      <h2 class="mb-4 text-xl font-semibold text-indigo-500">Add Newsletter</h2>
      <form class="flex flex-wrap gap-3" @submit.prevent="add">
        <Select v-model="siteId" :options="siteOptions" option-label="label" option-value="value" placeholder="Site" class="w-56" />
        <InputText v-model="email" type="email" class="flex-1" placeholder="user@gmail.com" />
        <Button
          type="submit"
          label="Create"
          :loading="adding"
          :disabled="!scopedSiteId || !email.trim()"
          v-tooltip.top="everySite ? 'Pick one website — a subscriber belongs to a single site.' : undefined"
        />
      </form>
      <!-- The picker is shared with the list below, so "All Websites" is a
           reachable state here even though nothing can be created in it. Say
           why the button is off rather than leaving it dead. -->
      <p v-if="everySite" class="mt-2 text-xs text-gray-500">
        <strong>All Websites</strong> scopes the list and the search below. Choose one website to add a subscriber.
      </p>
    </section>

    <section>
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-3">
          <h2 class="text-xl font-semibold text-indigo-500">Newsletter list</h2>
          <SelectButton v-model="view" :options="viewOptions" option-label="label" option-value="value" :allow-empty="false" />
          <SelectButton
            v-model="verifiedFilter"
            :options="verifiedOptions"
            option-label="label"
            option-value="value"
            :allow-empty="false"
            aria-label="Filter by verification status"
          />
          <!-- WHAT THEY SIGNED UP ON. Recorded on every signup; `Unknown` is
               both a missing device block and a block whose type the browser
               never stated. -->
          <Select
            v-model="device"
            :options="DEVICE_OPTIONS"
            option-label="label"
            option-value="value"
            placeholder="Any device"
            show-clear
            class="w-40"
            aria-label="Filter by the device the subscriber signed up on"
          />

          <!-- The two columns are two different kinds of fact: Country is
               geolocated from the signup address, Declared is what the person
               chose. The row where they disagree is the one a campaign
               targeted by country gets wrong. -->
          <div
            v-tooltip.bottom="'Only rows whose geolocated Country and chosen Declared country disagree. Rows with nothing declared are not a disagreement and are excluded.'"
            class="flex cursor-help items-center gap-2"
          >
            <ToggleSwitch v-model="countryMismatch" input-id="f-country-mismatch" />
            <label for="f-country-mismatch" class="text-sm text-gray-700">Country ≠ Declared</label>
          </div>

          <!-- The list is per site, so one person on three domains is three
               rows. This answers "how many different people" instead. -->
          <div
            v-tooltip.bottom="'One row per email address across every website. The verified copy is the one kept — it is the one that can be mailed — and the earliest wins among equals.'"
            class="flex cursor-help items-center gap-2"
          >
            <ToggleSwitch v-model="uniqueEmails" input-id="f-unique-emails" />
            <label for="f-unique-emails" class="text-sm text-gray-700">Unique emails</label>
          </div>

          <!-- Email search. Debounced, and Enter applies it immediately.
               `search` is typed into; `appliedSearch` is what the list and the
               count were actually asked for. -->
          <div class="flex flex-col">
            <div class="flex items-center gap-2">
              <InputText
                v-model="search"
                class="w-64"
                placeholder="Search email…"
                aria-label="Search subscribers by email"
                @input="onSearchInput"
                @keyup.enter="applySearch"
              />
              <Button
                v-if="search"
                icon="pi pi-times"
                text
                rounded
                size="small"
                aria-label="Clear search"
                @click="clearSearch"
              />
            </div>
            <p class="mt-1 text-xs text-gray-400">
              Matches the start of an address. Begin with <strong>@</strong> to find a whole domain.
              <span v-if="everySite" class="text-indigo-500">Searching every website.</span>
            </p>
          </div>

          <RecordCount
            :label="appliedSearch ? (isTrash ? 'Matching in Trash' : 'Matching') : (isTrash ? 'Total in Trash' : 'Total Newsletters')"
            :total="recordTotal"
            :loading="store.loading"
          />
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <!-- Active view actions -->
          <template v-if="!isTrash">
            <Button
              v-if="selectedIds.length > 0"
              :label="`Delete selected (${selectedIds.length})`"
              icon="pi pi-trash"
              severity="danger"
              size="small"
              @click="showBulkDelete = true"
            />
            <Button
              label="Delete all"
              icon="pi pi-trash"
              severity="danger"
              outlined
              size="small"
              :disabled="store.items.length === 0 || searchBlocksDeleteAll || scopeBlocksDeleteAll"
              v-tooltip.top="scopeBlocksDeleteAll ? 'Pick one website — this never runs across all of them at once.' : searchBlocksDeleteAll ? 'Clear the search first — this deletes every subscriber on the site, not just the matches.' : undefined"
              @click="showAllDelete = true"
            />
            <Button label="Import Excel" icon="pi pi-upload" outlined size="small" :loading="importing" v-tooltip.top="'Upload an .xlsx or .csv with an Email column'" @click="triggerImport" />
            <Button label="Export CSV" icon="pi pi-download" outlined size="small" :loading="exporting" @click="doExport" />
            <input ref="fileInput" type="file" accept=".xlsx,.csv" class="hidden" @change="onFileSelected" />
          </template>

          <!-- Trash view actions -->
          <template v-else>
            <Button
              v-if="selectedIds.length > 0"
              :label="`Restore selected (${selectedIds.length})`"
              icon="pi pi-replay"
              severity="success"
              size="small"
              :loading="actionLoading"
              @click="restoreSelected"
            />
            <Button
              v-if="selectedIds.length > 0"
              :label="`Delete permanently (${selectedIds.length})`"
              icon="pi pi-times-circle"
              severity="danger"
              size="small"
              @click="showBulkForce = true"
            />
          </template>
        </div>
      </div>

      <div class="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
        <DataTable
          v-model:selection="selected"
          :value="store.items"
          :loading="store.loading"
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
              {{ isTrash ? 'Trash is empty.' : 'No subscribers yet.' }}
            </div>
          </template>

          <Column selection-mode="multiple" :style="{ width: '3rem' }" />

          <Column field="email" header="Email address">
            <template #body="{ data }: { data: Newsletter }">
              <span class="text-gray-900">{{ data.email }}</span>
            </template>
          </Column>

          <!--
            WHICH SITE the address is on — shown only while the list spans all
            of them. The same address can legitimately exist on several sites
            (the unique key is (site_id, email)), so a cross-site result set
            without this column shows rows that look like duplicates and are
            not. Scoped to one site the column would repeat one value down the
            whole page, which is why it is conditional rather than always on.
          -->
          <Column v-if="everySite" header="Website" :style="{ width: '190px' }">
            <template #body="{ data }: { data: Newsletter }">
              <span v-if="data.site" class="text-gray-700">{{ data.site.name }}</span>
              <span v-else class="text-gray-300">—</span>
            </template>
          </Column>

          <Column header="Name" :style="{ width: '200px' }">
            <template #body="{ data }: { data: Newsletter }">
              <span v-if="data.full_name" class="text-gray-700">{{ data.full_name }}</span>
              <span v-else class="text-gray-300">—</span>
            </template>
          </Column>

          <Column header="Verified" :style="{ width: '120px' }">
            <template #body="{ data }: { data: Newsletter }">
              <span
                v-if="data.verified"
                class="inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700"
              >
                <i class="pi pi-check-circle text-[11px]" /> Verified
              </span>
              <span
                v-else
                class="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700"
              >
                <i class="pi pi-clock text-[11px]" /> Pending
              </span>
            </template>
          </Column>

          <!--
            When they clicked the verify link. Null for anyone still pending,
            and for subscribers who verified before this column existed — those
            rows are never sent the post-verification promotion, which is why
            an empty value here is worth being able to see.
          -->
          <Column header="Verified at" :style="{ width: '200px' }">
            <template #body="{ data }: { data: Newsletter }">
              <span v-if="data.verified_at" class="text-gray-600">{{ formatDate(data.verified_at) }}</span>
              <span
                v-else-if="data.verified"
                class="text-xs text-gray-400"
                v-tooltip.top="'Verified before this was recorded — not eligible for the post-verification promotion'"
              >
                not recorded
              </span>
              <span v-else class="text-gray-300">—</span>
            </template>
          </Column>

          <!--
            WHERE they signed up from — the address and the country beside it.

            Two columns rather than one because they answer different
            questions: the country is read down the list ("who is this campaign
            actually reaching"), the address is read one row at a time ("is
            this the same person who signed up four times this morning").

            Both are rendered through utils/signupOrigin, which holds the one
            rule that matters here: an address with no claim behind it
            (`remote_addr`, or nothing at all) is OUR hop, not theirs, and the
            country beside it names a datacentre. It is still shown — hiding it
            would make a site that stopped forwarding X-Visitor-IP look exactly
            like a site with no signups — but it is shown greyed, with the
            reason on hover.
          -->
          <Column header="Country" :style="{ width: '170px' }">
            <template #body="{ data }: { data: Newsletter }">
              <template v-if="placeLabel(data)">
                <span v-tooltip.top="sourceNote(data.ip_source)">
                  <!-- The flag keeps its own colour: greying an unattributable
                       row's text must not grey the emoji into a smudge. -->
                  <span v-if="placeFlag(data)" class="mr-1">{{ placeFlag(data) }}</span>
                  <span :class="isAttributable(data.ip_source) ? 'text-gray-900' : 'text-gray-400 italic'">
                    {{ placeLabel(data) }}
                  </span>
                </span>
                <span v-if="data.region" class="block text-xs text-gray-400">{{ data.region }}</span>
              </template>
              <span v-else class="text-gray-300">—</span>
            </template>
          </Column>

          <!--
            WHAT THEY SAID, immediately beside what their address resolved to.

            Its own column rather than a fallback inside the one above,
            because the two are different KINDS of fact and the useful reading
            is the comparison. A claim folded into the observation would look
            identical to a lookup that happened to return Austria, and the row
            worth noticing — Frankfurt address, Austria chosen, i.e. a
            traveller or a VPN — would disappear into the same cell.

            A dash is the common case and is not a gap: the field is optional
            on every subscribe form, so most rows have nothing here, and every
            row that predates the form does too. It is drawn in the same pale
            grey the Country column uses for "nothing recorded", so a reader
            scanning down sees an absence rather than an error.
          -->
          <Column header="Declared" :style="{ width: '150px' }">
            <template #body="{ data }: { data: Newsletter }">
              <template v-if="data.declared_country">
                <span v-tooltip.top="'Chosen by the subscriber on the signup form'">
                  <span v-if="countryFlag(data.declared_country_code)" class="mr-1">
                    {{ countryFlag(data.declared_country_code) }}
                  </span>
                  <span class="text-gray-900">{{ data.declared_country }}</span>
                </span>
              </template>
              <span v-else class="text-gray-300" v-tooltip.top="'Not stated — the field is optional'">—</span>
            </template>
          </Column>

          <!--
            WHERE ON THE SITE they subscribed, and what that page promised.

            One column, not three: the three facts are one story — "subscribed
            from the 100-spins offer page" — and splitting them across the table
            would put a path, an offer title and a type name in three places a
            reader has to assemble by eye. The path is the quiet line underneath
            because it is context; the offer and the spins are what decides which
            promotion this person receives.

            The free-spin pair is a SNAPSHOT: editing that offer afterwards does
            not change it, so this cell and an export taken a year apart agree.
            The offer TITLE disappears if the offer is deleted while the spins
            stay — the reference is nullOnDelete and the promise is not.

            A dash is the ordinary case, not a gap: an old cached page, a client
            with JavaScript off, or any subscription from a page that was not an
            offer's.
          -->
          <Column header="Signed up from" :style="{ width: '220px' }">
            <template #body="{ data }: { data: Newsletter }">
              <template v-if="data.source_path || data.special_offer_id">
                <span v-if="data.special_offer_title" class="block text-gray-900">
                  {{ data.special_offer_title }}
                </span>
                <span
                  v-else-if="data.special_offer_id"
                  class="block italic text-gray-400"
                  v-tooltip.top="'That offer has since been deleted — what it promised is still on file'"
                >
                  deleted offer
                </span>
                <span
                  v-if="data.signup_free_spins_type"
                  class="mt-0.5 inline-block rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800"
                  v-tooltip.top="'Recorded at signup. Later edits to the offer do not change it.'"
                >
                  {{ data.signup_free_spins_type }}
                </span>
                <span
                  v-if="data.source_path"
                  class="block truncate font-mono text-[11px] text-gray-400"
                  :title="data.source_path"
                >
                  {{ data.source_path }}
                </span>
              </template>
              <span v-else class="text-gray-300" v-tooltip.top="'The page was not reported'">—</span>
            </template>
          </Column>

          <!-- WHAT they signed up from, immediately beside WHERE.
               The two belong together: a Polish flag on a headless browser in
               a datacentre and a Polish flag on somebody's phone are the same
               cell until this one is next to it. -->
          <Column header="Device" :style="{ width: '210px' }">
            <template #body="{ data }: { data: Newsletter }">
              <DeviceCell :device="data.device" :summary="data.device_summary" />
            </template>
          </Column>

          <Column header="IP address" :style="{ width: '200px' }">
            <template #body="{ data }: { data: Newsletter }">
              <template v-if="data.ip_address">
                <span
                  class="font-mono text-xs"
                  :class="isAttributable(data.ip_source) ? 'text-gray-700' : 'text-gray-400'"
                  v-tooltip.top="sourceNote(data.ip_source)"
                >
                  {{ data.ip_address }}
                </span>
                <span
                  v-if="!isAttributable(data.ip_source)"
                  class="block text-[11px] text-amber-600"
                >
                  {{ sourceLabel(data.ip_source) }}
                </span>
              </template>
              <span v-else class="text-gray-300">—</span>
            </template>
          </Column>

          <Column :header="isTrash ? 'Deleted at' : 'Created at'" :style="{ width: '220px' }">
            <template #body="{ data }: { data: Newsletter }">
              <span class="text-gray-600">{{ formatDate(isTrash ? data.deleted_at : data.created_at) }}</span>
            </template>
          </Column>

          <Column header="Actions" :style="{ width: '130px' }">
            <template #body="{ data }: { data: Newsletter }">
              <template v-if="!isTrash">
                <Button icon="pi pi-trash" text severity="danger" size="small" v-tooltip="'Move to trash'" @click="deletingOne = data" />
              </template>
              <template v-else>
                <Button icon="pi pi-replay" text severity="success" size="small" v-tooltip="'Restore'" :loading="actionLoading" @click="restoreOne(data)" />
                <Button icon="pi pi-times-circle" text severity="danger" size="small" v-tooltip="'Delete permanently'" @click="forcingOne = data" />
              </template>
            </template>
          </Column>
        </DataTable>
      </div>
    </section>

    <!-- Import: confirm + choose verified state -->
    <Dialog
      :visible="showImportModal"
      modal
      header="Import subscribers"
      :style="{ width: '460px' }"
      @update:visible="(v: boolean) => { if (!v && !importing) closeImportModal() }"
    >
      <div class="space-y-4">
        <p class="text-sm text-gray-700">
          Import <strong>{{ pendingFile?.name }}</strong> into
          <strong>{{ currentSiteLabel }}</strong>.
        </p>
        <div class="flex items-start gap-3 rounded-lg bg-gray-50 p-3">
          <Checkbox v-model="importVerified" :binary="true" input-id="import-verified" :disabled="importing" />
          <label for="import-verified" class="cursor-pointer text-sm text-gray-700">
            <span class="font-medium text-gray-900">Accept these subscribers as verified</span>
            <span class="mt-0.5 block text-xs text-gray-500">
              Leave unchecked to import them as <strong>unverified</strong> (default). Check only if
              these contacts have already confirmed their email elsewhere.
            </span>
          </label>
        </div>

        <!-- Live progress: the import runs on a queue worker, so the numbers
             climb here while the job works through the file. -->
        <div v-if="importing" class="rounded-lg border border-indigo-100 bg-indigo-50 p-3 text-sm text-indigo-800">
          <p class="flex items-center gap-2 font-medium">
            <i class="pi pi-spin pi-spinner text-xs" />
            {{ importProgress?.status === 'processing' ? 'Importing…' : 'Queued…' }}
          </p>
          <p v-if="importProgress && importProgress.total > 0" class="mt-1 text-xs">
            {{ importProgress.imported }} added, {{ importProgress.skipped }} already on the list
            ({{ importProgress.total }} read so far)
          </p>
          <p v-else class="mt-1 text-xs">
            Waiting for a worker to pick the file up. You can leave this open.
          </p>
        </div>
      </div>
      <template #footer>
        <Button label="Cancel" text :disabled="importing" @click="closeImportModal" />
        <Button label="Import" icon="pi pi-upload" :loading="importing" @click="runImport" />
      </template>
    </Dialog>

    <!-- Active: single soft delete -->
    <Dialog :visible="deletingOne !== null" modal header="Move to trash" :style="{ width: '400px' }" @update:visible="deletingOne = null">
      <p class="text-sm text-gray-700">Move <strong>{{ deletingOne?.email }}</strong> to trash?</p>
      <template #footer>
        <Button label="Cancel" text @click="deletingOne = null" />
        <Button label="Move to trash" severity="danger" :loading="actionLoading" @click="confirmDeleteOne" />
      </template>
    </Dialog>

    <!-- Active: bulk soft delete -->
    <ConfirmDeleteDialog
      :visible="showBulkDelete"
      header="Delete selected"
      confirm-label="Move to trash"
      :loading="actionLoading"
      @update:visible="showBulkDelete = false"
      @confirm="confirmDeleteSelected"
    >
      Move <strong>{{ selectedIds.length }}</strong> selected subscriber(s) to trash?
    </ConfirmDeleteDialog>

    <!-- Active: delete all -->
    <ConfirmDeleteDialog
      :visible="showAllDelete"
      header="Delete all subscribers"
      confirm-label="Move all to trash"
      :loading="actionLoading"
      @update:visible="showAllDelete = false"
      @confirm="confirmDeleteAll"
    >
      Move <strong>all</strong> subscribers for <strong>{{ currentSiteLabel }}</strong> to trash? You can restore them later from the Trash tab.
    </ConfirmDeleteDialog>

    <!-- Trash: single permanent delete -->
    <ConfirmDeleteDialog
      :visible="forcingOne !== null"
      header="Delete permanently"
      confirm-label="Delete permanently"
      :loading="actionLoading"
      @update:visible="forcingOne = null"
      @confirm="confirmForceOne"
    >
      Permanently delete <strong>{{ forcingOne?.email }}</strong>? This <strong>cannot be undone</strong>.
    </ConfirmDeleteDialog>

    <!-- Trash: bulk permanent delete -->
    <ConfirmDeleteDialog
      :visible="showBulkForce"
      header="Delete permanently"
      confirm-label="Delete permanently"
      :loading="actionLoading"
      @update:visible="showBulkForce = false"
      @confirm="confirmForceSelected"
    >
      Permanently delete <strong>{{ selectedIds.length }}</strong> selected subscriber(s)? This <strong>cannot be undone</strong>.
    </ConfirmDeleteDialog>
  </div>
</template>
