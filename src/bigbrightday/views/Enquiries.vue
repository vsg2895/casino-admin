<script setup lang="ts">
/**
 * "Plan an event with us" — the enquiry inbox.
 *
 * READ AND MARK, nothing else. There is no reply box: replying happens in a
 * mail client, because a one-to-one conversation should not go through a bulk
 * transport, and because this company's correspondence should not depend on
 * the platform's mailer being configured.
 *
 * AN ENQUIRY IS NOT A SUBSCRIPTION. The public form says so to the reader, and
 * nothing here can promote one into the list — there is no such endpoint.
 * Somebody who wants both does both, each with its own consent record.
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
import type { BbdEnquiry, BbdEnquiryCounts } from '@shared/types/bigbrightday'

const toast = useToast()

const items = ref<BbdEnquiry[]>([])
const loading = ref(true)
const window_ = ref<PageWindow | null>(null)
const counts = ref<BbdEnquiryCounts | null>(null)
const busyId = ref<number | null>(null)

const PER_PAGE = 25
const filters = reactive({ status: '', search: '', page: 1 })

const statusOptions = [
  { label: 'All', value: '' },
  { label: 'Not answered', value: 'unhandled' },
  { label: 'Answered', value: 'handled' },
]

const pager = computed(() => pagerMeta(window_.value, counts.value?.total ?? null))

function query(): Record<string, string> {
  const q: Record<string, string> = {}
  if (filters.status) q.status = filters.status
  if (filters.search.trim()) q.search = filters.search.trim()
  return q
}

async function load(): Promise<void> {
  loading.value = true

  try {
    const [list, count] = await Promise.allSettled([
      api.listEnquiries({ ...query(), page: filters.page, per_page: PER_PAGE }),
      api.countEnquiries(query()),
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
  () => [filters.status, filters.search],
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

/** Both directions, so a mis-click is undoable without touching the database. */
async function toggleHandled(row: BbdEnquiry): Promise<void> {
  busyId.value = row.id

  try {
    const updated = await api.setEnquiryHandled(row.id, row.handled_at === null)
    const i = items.value.findIndex((e) => e.id === row.id)
    if (i !== -1) items.value[i] = updated
    await load()
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not update that enquiry.', life: 5000 })
  } finally {
    busyId.value = null
  }
}

const pendingDelete = ref<BbdEnquiry | null>(null)
const deleting = ref(false)

async function confirmDelete(): Promise<void> {
  const row = pendingDelete.value
  if (row === null) return

  deleting.value = true

  try {
    await api.deleteEnquiry(row.id)
    toast.add({ severity: 'success', summary: 'Deleted', detail: 'Enquiry removed.', life: 4000 })
    pendingDelete.value = null
    await load()
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not delete that enquiry.', life: 5000 })
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <div>
      <h2 class="text-lg font-semibold text-gray-900">Enquiries</h2>
      <p class="text-sm text-gray-500">
        People asking Big Bright Day to plan something. Reply from your mail client — sending an
        enquiry does not put anyone on the event list, and nothing here can.
      </p>
    </div>

    <div class="flex flex-wrap items-end gap-3">
      <Select v-model="filters.status" :options="statusOptions" option-label="label" option-value="value" class="w-48" />
      <InputText v-model="filters.search" placeholder="Name or email starts with…" class="w-72" />
      <span class="ml-auto rounded-full bg-amber-50 px-3 py-1.5 text-sm text-amber-800">
        {{ counts?.unhandled ?? '—' }} waiting
      </span>
      <span class="rounded-full bg-gray-100 px-3 py-1.5 text-sm text-gray-700">
        {{ counts?.total ?? '—' }} total
      </span>
    </div>

    <DataTable :value="items" :loading="loading" data-key="id" striped-rows class="text-sm">
      <template #empty>
        <p class="py-6 text-center text-sm text-gray-500">No enquiries yet.</p>
      </template>

      <Column header="From" :style="{ width: '220px' }">
        <template #body="{ data }: { data: BbdEnquiry }">
          <span class="font-medium text-gray-900">{{ data.name }}</span>
          <a :href="`mailto:${data.email}`" class="mt-0.5 block text-[11px] text-emerald-700 hover:underline">
            {{ data.email }}
          </a>
        </template>
      </Column>

      <Column header="Wants" :style="{ width: '170px' }">
        <template #body="{ data }: { data: BbdEnquiry }">
          <span class="text-gray-800">{{ data.event_type || '—' }}</span>
          <span class="mt-0.5 block text-[11px] text-gray-500">
            {{ data.preferred_date ? new Date(data.preferred_date).toLocaleDateString() : 'no date yet' }}
          </span>
        </template>
      </Column>

      <Column header="Message">
        <template #body="{ data }: { data: BbdEnquiry }">
          <p class="whitespace-pre-line text-[13px] leading-snug text-gray-700">{{ data.message }}</p>
        </template>
      </Column>

      <Column header="Sent" :style="{ width: '120px' }">
        <template #body="{ data }: { data: BbdEnquiry }">
          <span class="text-xs text-gray-500">
            {{ data.created_at ? new Date(data.created_at).toLocaleDateString() : '—' }}
          </span>
        </template>
      </Column>

      <Column header="Status" :style="{ width: '150px' }">
        <template #body="{ data }: { data: BbdEnquiry }">
          <Tag :severity="data.handled_at ? 'success' : 'warn'"
               :value="data.handled_at ? 'answered' : 'waiting'" />
        </template>
      </Column>

      <Column header="Actions" :style="{ width: '120px' }">
        <template #body="{ data }: { data: BbdEnquiry }">
          <div class="flex gap-1">
            <Button
              :icon="data.handled_at ? 'pi pi-undo' : 'pi pi-check'"
              text
              rounded
              :loading="busyId === data.id"
              :aria-label="data.handled_at ? 'Mark as waiting' : 'Mark as answered'"
              v-tooltip.top="data.handled_at ? 'Put it back' : 'Mark as answered'"
              @click="toggleHandled(data)"
            />
            <Button icon="pi pi-trash" text rounded severity="danger" aria-label="Delete"
                    v-tooltip.top="'Delete'" @click="pendingDelete = data" />
          </div>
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
      header="Delete enquiry"
      :loading="deleting"
      note="The message itself is gone for good. If you only want it out of the way, mark it as answered instead."
      @update:visible="pendingDelete = $event ? pendingDelete : null"
      @confirm="confirmDelete"
    >
      Delete the enquiry from <strong>{{ pendingDelete?.name }}</strong>?
    </ConfirmDeleteDialog>
  </div>
</template>
