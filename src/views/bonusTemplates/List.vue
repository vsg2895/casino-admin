<script setup lang="ts">
/**
 * Bonus Template Builder — the campaigns.
 *
 * Each row is a standing instruction: "N days after someone verifies, send them
 * this bonus, once". Nobody presses send, so the two things this screen has to
 * make unmissable are WHETHER a campaign is running and WHO it reaches.
 *
 * ── The two site columns are not the same site ──────────────────────────────
 *
 * "Brand" is the site whose name, address and footer the message carries.
 * "Reaches" is the audience, which defaults to EVERY site in the network. A
 * Winpalack-branded campaign mails roulettingo's subscribers under Winpalack's
 * name, and that is the feature rather than a bug — so the columns are labelled
 * apart and never merged.
 */
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import Button from 'primevue/button'
import SplitButton from 'primevue/splitbutton'
import Dialog from 'primevue/dialog'
import Tag from 'primevue/tag'
import Message from 'primevue/message'
import { useToast } from 'primevue/usetoast'
import axios from 'axios'
import RecordCount from '@/components/RecordCount.vue'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import * as api from '@/api/bonusTemplates'
import { pageWindow, pagerMeta } from '@/utils/pagination'
import { useSitesStore } from '@/stores/sitesStore'
import type { BonusTemplate } from '@shared/types/bonusTemplate'

const router = useRouter()
const toast = useToast()
const sitesStore = useSitesStore()

const items = ref<BonusTemplate[]>([])
const loading = ref(false)
const busyId = ref<number | null>(null)

// ── Server-side pagination ──────────────────────────────────────────────────
const page = ref(1)
const perPage = ref(25)
const meta = ref<{ total: number; last_page: number } | null>(null)
const totalRecords = computed(() => meta.value?.total ?? 0)
const first = computed(() => (page.value - 1) * perPage.value)

// From the dedicated COUNT endpoint, never from the listing.
const recordTotal = ref<number | null>(null)
const activeTotal = ref<number | null>(null)

// ── Filters ─────────────────────────────────────────────────────────────────
const search = ref('')
const siteId = ref<number | null>(null)
const status = ref<'active' | 'paused' | null>(null)

const siteOptions = computed(() => [
  { label: 'All brands', value: null },
  ...sitesStore.sites.map((s) => ({ label: s.name, value: s.id as number | null })),
])

const statusOptions: { label: string; value: 'active' | 'paused' | null }[] = [
  { label: 'Any state', value: null },
  { label: 'Running', value: 'active' },
  { label: 'Paused', value: 'paused' },
]

type Filters = Omit<api.BonusTemplateFilters, 'page' | 'per_page'>

function filters(): Filters {
  const out: Filters = {}
  const term = search.value.trim()
  if (term !== '') out.search = term
  if (siteId.value !== null) out.site_id = siteId.value
  if (status.value !== null) out.status = status.value
  return out
}

const hasFilters = computed(() => Object.keys(filters()).length > 0)

async function reload(): Promise<void> {
  loading.value = true
  try {
    const applied = filters()
    const [list, count] = await Promise.all([
      api.listBonusTemplates({ page: page.value, per_page: perPage.value, ...applied }),
      // Never fatal: a failed count must not take the listing down with it.
      api.countBonusTemplates(applied).catch(() => null),
    ])
    items.value = list.data
    meta.value = pagerMeta(pageWindow(list), count?.total ?? null)
    perPage.value = list.meta.per_page
    recordTotal.value = count?.total ?? null
    activeTotal.value = count?.active ?? null
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to load campaigns.', life: 4000 })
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
  page.value = 1
  await reload()
}

async function clearFilters(): Promise<void> {
  search.value = ''
  siteId.value = null
  status.value = null
  await applyFilters()
}

onMounted(async () => {
  await Promise.all([reload(), sitesStore.fetchSites()])
})

// ── Activate / pause ────────────────────────────────────────────────────────

/**
 * Blockers from a refused activation, shown in their own dialog.
 *
 * The server sends sentences rather than field names because each one is a
 * single edit away from fixed — "cannot activate" with no reason is the kind of
 * dead end that turns into a support email.
 */
const blockers = ref<string[]>([])
const blockedName = ref('')

async function activate(row: BonusTemplate): Promise<void> {
  busyId.value = row.id
  try {
    await api.activateBonusTemplate(row.id)
    toast.add({
      severity: 'success',
      summary: 'Running',
      detail: `“${row.name}” is live. Recipients who become due from now on will receive it.`,
      life: 4000,
    })
    await reload()
  } catch (e: unknown) {
    if (axios.isAxiosError(e) && e.response?.status === 422) {
      const data = e.response.data as { blockers?: string[]; message?: string }
      blockers.value = data.blockers ?? [data.message ?? 'This campaign is not ready to send yet.']
      blockedName.value = row.name
    } else {
      toast.add({ severity: 'error', summary: 'Error', detail: 'Could not activate that campaign.', life: 4000 })
    }
  } finally {
    busyId.value = null
  }
}

async function pause(row: BonusTemplate): Promise<void> {
  busyId.value = row.id
  try {
    await api.pauseBonusTemplate(row.id)
    toast.add({
      severity: 'success',
      summary: 'Paused',
      // Worth stating: the job re-reads the flag, so this also stops messages
      // that were already queued, not only the next sweep.
      detail: `“${row.name}” is paused, including anything already queued.`,
      life: 4000,
    })
    await reload()
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not pause that campaign.', life: 4000 })
  } finally {
    busyId.value = null
  }
}

async function duplicate(row: BonusTemplate): Promise<void> {
  busyId.value = row.id
  try {
    const copy = await api.duplicateBonusTemplate(row.id)
    toast.add({ severity: 'success', summary: 'Duplicated', detail: `Created “${copy.name}”, paused.`, life: 3500 })
    await router.push({ name: 'bonus-template-edit', params: { id: copy.id } })
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not duplicate that campaign.', life: 4000 })
  } finally {
    busyId.value = null
  }
}

// ── Delete ──────────────────────────────────────────────────────────────────
const deleting = ref<BonusTemplate | null>(null)
const deleteBusy = ref(false)

async function confirmDelete(): Promise<void> {
  const row = deleting.value
  if (row === null) return
  deleteBusy.value = true
  try {
    await api.deleteBonusTemplate(row.id)
    deleting.value = null
    toast.add({ severity: 'success', summary: 'Deleted', detail: `“${row.name}” was removed.`, life: 3000 })
    await reload()
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not delete that campaign.', life: 4000 })
  } finally {
    deleteBusy.value = false
  }
}

// ── Row helpers ─────────────────────────────────────────────────────────────

const AUDIENCE_LABELS: Record<string, string> = {
  newsletter: 'Subscribers',
  users: 'Members',
  both: 'Subscribers + members',
}

function audienceLabel(row: BonusTemplate): string {
  return AUDIENCE_LABELS[row.audience] ?? row.audience
}

/** Who the campaign reaches — the recipient scope, never the branding site. */
function reachLabel(row: BonusTemplate): string {
  if (row.recipient_scope === 'all_sites') return 'Every site'
  const n = row.recipient_site_ids?.length ?? 0
  return n === 1 ? '1 selected site' : `${n} selected sites`
}

function formatDate(iso: string | null | undefined): string {
  return iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '—'
}

/**
 * ── The two shapes of campaign ──────────────────────────────────────────────
 *
 * They differ in the MIDDLE OF THE MESSAGE and nowhere else: one casino told
 * through the `{{bonus_*}}` placeholders, or a list of casinos each with its
 * own logo, terms and button. Brand, audience, delay, once-ever delivery and
 * the send history are the same campaign either way.
 *
 * The shape is chosen HERE rather than inside the editor because it decides
 * which sections that screen shows — asking for it on the way in is one
 * decision, and asking for it halfway through writing the copy is a redesign.
 */
function createSingle(): void {
  void router.push({ name: 'bonus-template-create' })
}

function createMulti(): void {
  void router.push({ name: 'bonus-template-create', query: { layout: 'multi' } })
}

const createOptions = [
  {
    label: 'One casino',
    icon: 'pi pi-ticket',
    command: createSingle,
  },
  {
    label: 'Several casinos',
    icon: 'pi pi-list',
    command: createMulti,
  },
]

/** How many offers a multi campaign carries — what its Casino cell says. */
function offerCount(row: BonusTemplate): number {
  return row.bonus_rows?.length ?? 0
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold text-gray-900">Bonus Template Builder</h2>
        <p class="max-w-3xl text-sm text-gray-500">
          Standing campaigns: a set number of days after someone verifies their address, they
          receive one bonus email — once, ever. Nobody presses send, so a running campaign keeps
          mailing new recipients as they become due.
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <RecordCount label="Campaigns" :total="recordTotal" :loading="loading" />
        <RecordCount label="Running" :total="activeTotal" :loading="loading" />
        <Button
          label="Send history"
          icon="pi pi-history"
          severity="secondary"
          outlined
          @click="router.push({ name: 'bonus-template-history' })"
        />
        <!-- Pressing the button itself starts the original, one-casino
             campaign; the arrow offers the list layout. The common case stays
             one click, and the second shape is never hidden. -->
        <SplitButton
          label="New campaign"
          icon="pi pi-plus"
          :model="createOptions"
          @click="createSingle"
        />
      </div>
    </div>

    <!-- Filters -->
    <div class="flex flex-wrap items-center gap-3">
      <InputText v-model="search" placeholder="Search by name" class="w-64" @keyup.enter="applyFilters" />
      <Select
        v-model="siteId"
        :options="siteOptions"
        option-label="label"
        option-value="value"
        class="w-52"
        placeholder="All brands"
      />
      <Select
        v-model="status"
        :options="statusOptions"
        option-label="label"
        option-value="value"
        class="w-40"
        placeholder="Any state"
      />
      <Button label="Apply" icon="pi pi-filter" :loading="loading" @click="applyFilters" />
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
        :rows-per-page-options="[25, 50, 100]"
        current-page-report-template="{first}–{last} of {totalRecords}"
        paginator-template="FirstPageLink PrevPageLink PageLinks NextPageLink LastPageLink RowsPerPageDropdown CurrentPageReport"
        :pt="{ root: { class: 'text-sm' } }"
        @page="onPage"
      >
        <template #empty>
          <div class="py-10 text-center text-sm text-gray-400">
            {{ hasFilters ? 'No campaigns match these filters.' : 'No campaigns yet.' }}
          </div>
        </template>

        <Column field="name" header="Campaign">
          <template #body="{ data }: { data: BonusTemplate }">
            <button
              class="text-left font-medium text-indigo-700 hover:underline"
              @click="router.push({ name: 'bonus-template-edit', params: { id: data.id } })"
            >
              {{ data.name }}
            </button>
            <p class="max-w-[22rem] truncate text-xs text-gray-500" :title="data.subject">
              {{ data.subject }}
            </p>
          </template>
        </Column>

        <Column header="Casino" :style="{ width: '200px' }">
          <template #body="{ data }: { data: BonusTemplate }">
            <!-- A multi campaign has no single casino: it carries a list, and
                 how long that list is is the useful thing to show. -->
            <template v-if="data.layout === 'multi'">
              <span class="text-gray-700">
                {{ offerCount(data) }} offer{{ offerCount(data) === 1 ? '' : 's' }}
              </span>
              <p class="text-xs text-indigo-600">Multi-bonus list</p>
            </template>
            <template v-else-if="data.casino">
              <span class="text-gray-700">{{ data.casino.name }}</span>
              <!-- The bonus line itself: it is what the campaign advertises,
                   and two campaigns on one brand are told apart by it. -->
              <p v-if="data.casino.bonuses" class="text-xs text-indigo-600">
                {{ data.casino.bonuses }}
              </p>
            </template>
            <!-- The snapshot still renders, so this is a note rather than a fault. -->
            <span v-else-if="data.casino_id === null" class="text-xs text-gray-400">None attached</span>
            <span v-else class="text-xs text-amber-700">Casino deleted — frozen copy in use</span>
            <p v-if="data.bonus_is_stale" class="mt-0.5 text-xs text-amber-700">Bonus has changed since</p>
          </template>
        </Column>

        <!-- Brand and audience are DIFFERENT sites. See the file header. -->
        <Column header="Brand" :style="{ width: '150px' }">
          <template #body="{ data }: { data: BonusTemplate }">
            <span v-if="data.site" class="text-gray-700">{{ data.site.name }}</span>
            <span v-else class="text-xs text-gray-400">Site deleted</span>
          </template>
        </Column>

        <Column header="Reaches" :style="{ width: '190px' }">
          <template #body="{ data }: { data: BonusTemplate }">
            <span class="text-gray-700">{{ reachLabel(data) }}</span>
            <p class="text-xs text-gray-500">{{ audienceLabel(data) }}</p>
          </template>
        </Column>

        <Column header="Delay" :style="{ width: '110px' }">
          <template #body="{ data }: { data: BonusTemplate }">
            <span class="text-gray-700">{{ data.delay_days }} day{{ data.delay_days === 1 ? '' : 's' }}</span>
            <p v-if="data.include_existing" class="text-xs text-gray-500">incl. backlog</p>
          </template>
        </Column>

        <Column header="State" :style="{ width: '170px' }">
          <template #body="{ data }: { data: BonusTemplate }">
            <Tag
              :value="data.is_active ? 'Running' : 'Paused'"
              :severity="data.is_active ? 'success' : 'secondary'"
            />
            <p v-if="data.is_active" class="mt-1 text-xs text-gray-500">
              since {{ formatDate(data.activated_at) }}
            </p>
          </template>
        </Column>

        <Column header="Sent" :style="{ width: '150px' }">
          <template #body="{ data }: { data: BonusTemplate }">
            <button
              class="tabular-nums text-gray-900 hover:underline"
              @click="router.push({ name: 'bonus-template-history', query: { template: data.id } })"
            >
              {{ (data.sent_count ?? 0).toLocaleString() }}
            </button>
            <p v-if="(data.failed_count ?? 0) > 0" class="text-xs text-red-600">
              {{ data.failed_count }} failed
            </p>
            <p v-if="(data.queued_count ?? 0) > 0" class="text-xs text-gray-500">
              {{ data.queued_count }} in flight
            </p>
          </template>
        </Column>

        <!--
          Wider than the icons need, and deliberately fixed: the first button
          carries a WORD whose length changes with the state ("Activate" /
          "Pause"), so a column sized to its content would shift the other five
          icons sideways every time a campaign is switched on or off.
        -->
        <Column header="" :style="{ width: '300px' }">
          <template #body="{ data }: { data: BonusTemplate }">
            <div class="flex items-center justify-end gap-1">
              <Button
                v-if="!data.is_active"
                v-tooltip.top="'Start sending'"
                icon="pi pi-play"
                label="Activate"
                text
                severity="success"
                :loading="busyId === data.id"
                @click="activate(data)"
              />
              <Button
                v-else
                v-tooltip.top="'Stop sending'"
                icon="pi pi-pause"
                label="Pause"
                text
                severity="warn"
                :loading="busyId === data.id"
                @click="pause(data)"
              />
              <Button
                v-tooltip.top="'Edit'"
                icon="pi pi-pencil"
                text
                rounded
                severity="secondary"
                @click="router.push({ name: 'bonus-template-edit', params: { id: data.id } })"
              />
              <Button
                v-tooltip.top="'Duplicate, paused'"
                icon="pi pi-copy"
                text
                rounded
                severity="secondary"
                :loading="busyId === data.id"
                @click="duplicate(data)"
              />
              <Button
                v-tooltip.top="'Send history'"
                icon="pi pi-history"
                text
                rounded
                severity="secondary"
                @click="router.push({ name: 'bonus-template-history', query: { template: data.id } })"
              />
              <Button
                v-tooltip.top="'Delete'"
                icon="pi pi-trash"
                text
                rounded
                severity="danger"
                @click="deleting = data"
              />
            </div>
          </template>
        </Column>
      </DataTable>
    </div>

    <!-- Why an activation was refused. Sentences, straight from the server. -->
    <Dialog
      :visible="blockers.length > 0"
      modal
      :header="`“${blockedName}” is not ready yet`"
      :style="{ width: '480px' }"
      @update:visible="blockers = []"
    >
      <ul class="list-inside list-disc space-y-1 text-sm text-gray-700">
        <li v-for="(reason, i) in blockers" :key="i">{{ reason }}</li>
      </ul>
      <template #footer>
        <Button label="Close" text @click="blockers = []" />
      </template>
    </Dialog>

    <ConfirmDeleteDialog
      :visible="deleting !== null"
      header="Delete this campaign?"
      :loading="deleteBusy"
      @update:visible="deleting = null"
      @confirm="confirmDelete"
    >
      <div class="space-y-3">
        <p>
          <strong>{{ deleting?.name }}</strong> will stop sending immediately and disappear from
          this list.
        </p>
        <!-- Worth saying, because it is the opposite of what a delete usually
             does and it is what makes the button safe to press. -->
        <Message severity="info" :closable="false">
          Its send history is kept, so you can still see who was mailed. The delete is reversible
          in the database if you need it back.
        </Message>
      </div>
    </ConfirmDeleteDialog>
  </div>
</template>
