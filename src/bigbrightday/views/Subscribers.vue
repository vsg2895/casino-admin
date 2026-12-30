<script setup lang="ts">
/**
 * Big Bright Day's event list.
 *
 * THERE IS NO "ADD SUBSCRIBER" BUTTON AND THERE WILL NOT BE. Every row here
 * carries the sentence its owner ticked and the moment they ticked it; an
 * address typed in by an operator has neither, and a list whose consent can
 * be manufactured from the admin is not a consent-based list. The API has no
 * store endpoint either — this is not just a missing button.
 *
 * The CONSENT column is the point of the screen. It is the evidence the whole
 * list rests on, and the day somebody complains it is the first thing anyone
 * needs to read.
 */
import { computed, reactive, ref, watch, onMounted } from 'vue'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import Button from 'primevue/button'
import Tag from 'primevue/tag'
import Select from 'primevue/select'
import InputText from 'primevue/inputtext'
import Paginator from 'primevue/paginator'
import { useToast } from 'primevue/usetoast'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import * as api from '@/bigbrightday/api'
import { pageWindow, pagerMeta } from '@/utils/pagination'
import type { PageWindow } from '@/utils/pagination'
import type { BbdSubscriber, BbdSubscriberCounts } from '@shared/types/bigbrightday'

const toast = useToast()

const items = ref<BbdSubscriber[]>([])
const loading = ref(true)
const window_ = ref<PageWindow | null>(null)
const counts = ref<BbdSubscriberCounts | null>(null)

const PER_PAGE = 50

const filters = reactive({ status: '', interest: '', search: '', page: 1 })

const statusOptions = [
  { label: 'Any status', value: '' },
  { label: 'Confirmed', value: 'confirmed' },
  { label: 'Pending', value: 'pending' },
  { label: 'Unsubscribed', value: 'unsubscribed' },
]

const interestOptions = [
  { label: 'Any interest', value: '' },
  ...['Public', 'Family', 'Music', 'Business'].map((t) => ({ label: t, value: t })),
]

const pager = computed(() => pagerMeta(window_.value, counts.value?.total ?? null))

function query(): Record<string, string> {
  const q: Record<string, string> = {}

  if (filters.status) q.status = filters.status
  if (filters.interest) q.interest = filters.interest
  if (filters.search.trim()) q.search = filters.search.trim()

  return q
}

async function load(): Promise<void> {
  loading.value = true

  try {
    const params = { ...query(), page: filters.page, per_page: PER_PAGE }

    const [list, count] = await Promise.allSettled([
      api.listSubscribers(params),
      api.countSubscribers(query()),
    ])

    if (list.status === 'fulfilled') {
      items.value = list.value.data
      window_.value = pageWindow(list.value)
    }

    counts.value = count.status === 'fulfilled' ? count.value : null
  } finally {
    loading.value = false
  }
}

let timer: ReturnType<typeof setTimeout>
watch(
  () => [filters.status, filters.interest, filters.search],
  () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      filters.page = 1
      void load()
    }, 300)
  },
)
watch(() => filters.page, load)
onMounted(load)

/*
 * A real navigation, not an XHR: the response is a streamed CSV and the
 * browser's own download handling should receive it. It carries the SAME
 * filters the screen is showing, so the file is what the operator is looking
 * at rather than the whole table.
 */
function exportCsv(): void {
  window.location.href = api.exportSubscribersUrl(query())
}

function severity(s: BbdSubscriber['status']): string {
  return s === 'confirmed' ? 'success' : s === 'pending' ? 'warn' : 'secondary'
}

const pendingDelete = ref<BbdSubscriber | null>(null)
const deleting = ref(false)

async function confirmDelete(): Promise<void> {
  const row = pendingDelete.value
  if (row === null) return

  deleting.value = true

  try {
    const res = await api.deleteSubscriber(row.id)
    toast.add({ severity: 'success', summary: 'Erased', detail: res.message, life: 7000 })
    pendingDelete.value = null
    await load()
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not erase that row.', life: 5000 })
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <div>
      <h2 class="text-lg font-semibold text-gray-900">Subscribers</h2>
      <p class="text-sm text-gray-500">
        People who asked for Big Bright Day event emails. A separate list from every casino
        site — no casino campaign can reach these addresses.
      </p>
    </div>

    <div class="flex flex-wrap items-end gap-3">
      <Select v-model="filters.status" :options="statusOptions" option-label="label" option-value="value" class="w-48" />
      <Select v-model="filters.interest" :options="interestOptions" option-label="label" option-value="value" class="w-48" />
      <InputText v-model="filters.search" placeholder="Email starts with… (@ for a domain)" class="w-72" />
      <Button label="Export CSV" icon="pi pi-download" severity="secondary" outlined class="ml-auto" @click="exportCsv" />
    </div>

    <!-- Every badge shows the COUNT endpoint's own number, computed from the
         same filtered set as the rows, so a badge and its list always agree. -->
    <div class="flex flex-wrap gap-2 text-sm">
      <span class="rounded-full bg-gray-100 px-3 py-1.5 text-gray-700">{{ counts?.total ?? '—' }} total</span>
      <span class="rounded-full bg-emerald-50 px-3 py-1.5 text-emerald-800">{{ counts?.confirmed ?? '—' }} confirmed</span>
      <span class="rounded-full bg-amber-50 px-3 py-1.5 text-amber-800">{{ counts?.pending ?? '—' }} pending</span>
      <span class="rounded-full bg-gray-100 px-3 py-1.5 text-gray-600">{{ counts?.unsubscribed ?? '—' }} unsubscribed</span>
    </div>

    <DataTable :value="items" :loading="loading" data-key="id" striped-rows class="text-sm">
      <template #empty>
        <p class="py-6 text-center text-sm text-gray-500">Nobody has subscribed yet.</p>
      </template>

      <Column header="Email" :style="{ width: '260px' }">
        <template #body="{ data }: { data: BbdSubscriber }">
          <span class="font-medium text-gray-900">{{ data.email }}</span>
        </template>
      </Column>

      <Column header="Status" :style="{ width: '150px' }">
        <template #body="{ data }: { data: BbdSubscriber }">
          <Tag :severity="severity(data.status)" :value="data.status" />
          <!-- Why a pending row is not a problem to fix: it is the whole point
               of double opt-in, and an operator must not go looking for a way
               to confirm it on somebody's behalf. -->
          <span v-if="data.status === 'pending'" class="mt-0.5 block text-[11px] text-gray-500">
            never mailed until they press their link
          </span>
        </template>
      </Column>

      <Column header="Interests" :style="{ width: '200px' }">
        <template #body="{ data }: { data: BbdSubscriber }">
          <span class="text-gray-700">{{ data.interests.join(', ') || '—' }}</span>
        </template>
      </Column>

      <Column header="Consent" :style="{ width: '320px' }">
        <template #body="{ data }: { data: BbdSubscriber }">
          <p class="text-[11px] leading-snug text-gray-600">“{{ data.consent_text }}”</p>
          <p class="mt-0.5 text-[11px] text-gray-400">
            {{ new Date(data.consent_at).toLocaleString() }}{{ data.consent_ip ? ` · ${data.consent_ip}` : '' }}
          </p>
        </template>
      </Column>

      <Column header="" :style="{ width: '70px' }">
        <template #body="{ data }: { data: BbdSubscriber }">
          <Button icon="pi pi-trash" text rounded severity="danger" aria-label="Erase"
                  v-tooltip.top="'Erase this person'" @click="pendingDelete = data" />
        </template>
      </Column>
    </DataTable>

    <Paginator
      v-if="pager.total > PER_PAGE"
      :rows="PER_PAGE"
      :total-records="pager.total"
      :first="(filters.page - 1) * PER_PAGE"
      @page="filters.page = $event.page + 1"
    />

    <ConfirmDeleteDialog
      :visible="pendingDelete !== null"
      header="Erase subscriber"
      confirm-label="Erase"
      :loading="deleting"
      note="This is for an erasure request, not an opt-out. Unsubscribing keeps the row, which is what stops them being re-added later; erasing removes it and their send history with it."
      @update:visible="pendingDelete = $event ? pendingDelete : null"
      @confirm="confirmDelete"
    >
      Permanently erase <strong>{{ pendingDelete?.email }}</strong>?
    </ConfirmDeleteDialog>
  </div>
</template>
