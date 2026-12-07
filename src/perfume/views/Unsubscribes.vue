<script setup lang="ts">
/**
 * Big Glow Day · Unsubscribes — who left the shop's mailing list, and when.
 *
 * SEPARATE from Admin → Unsubscribes, which lists the casino network's
 * opt-outs. Those are rows in `unsubscribes`, one per (site, address,
 * stream), because an address belongs to many sites and may leave one stream
 * while staying on another. The shop has one list, one email and no sites, so
 * leaving is the subscriber's own state — `active = false` plus the moment it
 * happened. Nothing is shared but the shape of the screen.
 *
 * Clearing a row puts the address back on the list; it never deletes the
 * subscriber. Deleting is on the Subscribers screen next door.
 */
import { ref, onMounted, watch } from 'vue'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import InputText from 'primevue/inputtext'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import Paginator, { type PageState } from 'primevue/paginator'
import { useToast } from 'primevue/usetoast'
import RecordCount from '@/components/RecordCount.vue'
import {
  listPerfumeUnsubscribes,
  countPerfumeUnsubscribes,
  exportPerfumeUnsubscribes,
  clearPerfumeUnsubscribe,
  type ProductListMeta,
} from '../api'
import type { PerfumeSubscriber } from '@shared/types/perfume'

const toast = useToast()

const items = ref<PerfumeSubscriber[]>([])
const meta = ref<ProductListMeta>({ current_page: 1, last_page: 1, per_page: 50, total: 0 })
const loading = ref(false)
const search = ref('')
const first = ref(0) // paginator offset

const exporting = ref(false)
const clearing = ref<PerfumeSubscriber | null>(null)
const actionLoading = ref(false)

/** The badge's figure comes from /count, never from the pager's estimate. */
const recordTotal = ref<number | null>(null)

function formatDate(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '—'
}

async function load(): Promise<void> {
  loading.value = true
  try {
    const page = Math.floor(first.value / meta.value.per_page) + 1
    // One filter object drives both calls, so the badge can never disagree
    // with the rows on screen.
    const filters = { search: search.value.trim() || undefined }
    const [res, count] = await Promise.all([
      listPerfumeUnsubscribes({ ...filters, page, per_page: meta.value.per_page }),
      // Never fatal: a failed count must not take the listing down with it.
      countPerfumeUnsubscribes(filters).catch(() => null),
    ])
    items.value = res.data
    meta.value = res.meta
    recordTotal.value = count ?? res.meta.total
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not load unsubscribes.', life: 4000 })
  } finally {
    loading.value = false
  }
}

function onPage(state: PageState): void {
  first.value = state.first
  void load()
}

async function doExport(): Promise<void> {
  exporting.value = true
  try {
    await exportPerfumeUnsubscribes({ search: search.value.trim() || undefined })
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Export failed.', life: 4000 })
  } finally {
    exporting.value = false
  }
}

async function confirmClear(): Promise<void> {
  if (!clearing.value) return
  actionLoading.value = true
  try {
    await clearPerfumeUnsubscribe(clearing.value.id)
    toast.add({
      severity: 'success',
      summary: 'Back on the list',
      detail: 'The opt-out is cleared — this address can receive the shop’s email again.',
      life: 3000,
    })
    clearing.value = null
    await load()
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to clear the opt-out.', life: 4000 })
  } finally {
    actionLoading.value = false
  }
}

let timer: ReturnType<typeof setTimeout> | undefined
watch(search, () => {
  clearTimeout(timer)
  timer = setTimeout(() => {
    first.value = 0
    void load()
  }, 400)
})

onMounted(load)
</script>

<template>
  <div class="space-y-4">
    <section class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="text-xl font-semibold text-indigo-500">Big Glow Day · Unsubscribes</h2>
        <p class="mt-1 text-sm text-gray-500">
          Addresses that left the shop's mailing list. Separate from the casino sites' unsubscribes —
          this list is Big Glow Day's own.
        </p>
      </div>
      <RecordCount label="Total Unsubscribes" :total="recordTotal" :loading="loading" />
    </section>

    <section class="flex flex-wrap items-center justify-between gap-3">
      <InputText v-model="search" placeholder="Search email or name" class="w-72" />
      <Button
        label="Export CSV"
        icon="pi pi-download"
        outlined
        size="small"
        :loading="exporting"
        :disabled="(recordTotal ?? 0) === 0"
        @click="doExport"
      />
    </section>

    <section class="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
      <DataTable :value="items" :loading="loading" data-key="id" striped-rows :pt="{ root: { class: 'text-sm' } }">
        <template #empty>
          <div class="py-10 text-center text-sm text-gray-400">
            Nobody has unsubscribed from the shop's list.
          </div>
        </template>

        <Column field="email" header="Email address">
          <template #body="{ data }: { data: PerfumeSubscriber }">
            <span class="text-gray-900">{{ data.email }}</span>
          </template>
        </Column>

        <Column header="Name" :style="{ width: '200px' }">
          <template #body="{ data }: { data: PerfumeSubscriber }">
            <span class="text-gray-700">{{ data.name || '—' }}</span>
          </template>
        </Column>

        <Column header="Unsubscribed at" :style="{ width: '190px' }">
          <template #body="{ data }: { data: PerfumeSubscriber }">
            <span class="text-gray-600">{{ formatDate(data.unsubscribed_at) }}</span>
          </template>
        </Column>

        <Column header="Subscribed at" :style="{ width: '190px' }">
          <template #body="{ data }: { data: PerfumeSubscriber }">
            <span class="text-gray-600">{{ formatDate(data.created_at) }}</span>
          </template>
        </Column>

        <Column header="Actions" :style="{ width: '110px' }">
          <template #body="{ data }: { data: PerfumeSubscriber }">
            <Button
              v-tooltip="'Clear opt-out'"
              icon="pi pi-times-circle"
              text
              severity="danger"
              size="small"
              @click="clearing = data"
            />
          </template>
        </Column>
      </DataTable>

      <Paginator
        v-if="meta.total > meta.per_page"
        :first="first"
        :rows="meta.per_page"
        :total-records="meta.total"
        @page="onPage"
      />
    </section>

    <Dialog
      :visible="clearing !== null"
      modal
      header="Clear opt-out"
      :style="{ width: '440px' }"
      @update:visible="clearing = null"
    >
      <p class="text-sm text-gray-700">
        Put <strong>{{ clearing?.email }}</strong> back on the shop's mailing list? They asked to
        leave on {{ formatDate(clearing?.unsubscribed_at ?? null) }}, so only do this if they asked
        to come back. The subscriber is not deleted either way.
      </p>
      <template #footer>
        <Button label="Cancel" text @click="clearing = null" />
        <Button label="Clear opt-out" severity="danger" :loading="actionLoading" @click="confirmClear" />
      </template>
    </Dialog>
  </div>
</template>
