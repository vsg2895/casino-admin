<script setup lang="ts">
/**
 * Big Bright Day — the events list.
 *
 * The COLUMNS are chosen around the one question an operator opens this to
 * ask: what is coming up, and has anybody been told about it. So "Announced"
 * is a column rather than something buried in the editor, and an event that
 * is published but unannounced is the row that stands out.
 */
import { computed, reactive, ref, watch, onMounted } from 'vue'
import { useRouter } from 'vue-router'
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
import type { BbdEvent } from '@shared/types/bigbrightday'

const router = useRouter()
const toast = useToast()

const items = ref<BbdEvent[]>([])
const loading = ref(true)
const window_ = ref<PageWindow | null>(null)
const total = ref<number | null>(null)

const filters = reactive({
  status: '' as string,
  type: '' as string,
  search: '',
  page: 1,
})

const PER_PAGE = 25

const statusOptions = [
  { label: 'Any status', value: '' },
  { label: 'Draft', value: 'draft' },
  { label: 'Published', value: 'published' },
  { label: 'Cancelled', value: 'cancelled' },
]

const typeOptions = [
  { label: 'Any type', value: '' },
  { label: 'Public', value: 'Public' },
  { label: 'Family', value: 'Family' },
  { label: 'Music', value: 'Music' },
  { label: 'Business', value: 'Business' },
]

const pager = computed(() => pagerMeta(window_.value, total.value))

function params(): Record<string, unknown> {
  return {
    status: filters.status || undefined,
    type: filters.type || undefined,
    search: filters.search.trim() || undefined,
    page: filters.page,
    per_page: PER_PAGE,
  }
}

async function load(): Promise<void> {
  loading.value = true

  try {
    /*
     * The listing and the count run CONCURRENTLY and the count is allowed to
     * fail: `pagerMeta` falls back to what the page itself proves, so a dead
     * count endpoint costs an exact total rather than the whole screen.
     */
    const [list, count] = await Promise.allSettled([
      api.listEvents(params()),
      api.countEvents(params()),
    ])

    if (list.status === 'fulfilled') {
      items.value = list.value.data
      window_.value = pageWindow(list.value)
    }

    total.value = count.status === 'fulfilled' ? count.value.total : null
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not load events.', life: 5000 })
  } finally {
    loading.value = false
  }
}

// Debounced, so typing a title is one request rather than one per keystroke.
let timer: ReturnType<typeof setTimeout>
watch(
  () => [filters.status, filters.type, filters.search],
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

function statusSeverity(e: BbdEvent): string {
  return e.status === 'published' ? 'success' : e.status === 'cancelled' ? 'danger' : 'secondary'
}

function when(e: BbdEvent): string {
  return new Date(e.starts_at).toLocaleString(undefined, {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

// ── Delete ──────────────────────────────────────────────────────────────────
const pendingDelete = ref<BbdEvent | null>(null)
const deleting = ref(false)

async function confirmDelete(): Promise<void> {
  const row = pendingDelete.value
  if (row === null) return

  deleting.value = true

  try {
    const res = await api.deleteEvent(row.id)
    toast.add({ severity: 'success', summary: 'Deleted', detail: res.message, life: 5000 })
    pendingDelete.value = null
    await load()
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not delete that event.', life: 5000 })
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold text-gray-900">Events</h2>
        <p class="text-sm text-gray-500">
          What Big Bright Day is putting on. A draft is invisible on the public site; a
          cancelled event stays visible on purpose, because people have the date.
        </p>
      </div>
      <Button
        label="New event"
        icon="pi pi-plus"
        @click="router.push({ name: 'bbd-event-new' })"
      />
    </div>

    <div class="flex flex-wrap items-end gap-3">
      <Select v-model="filters.status" :options="statusOptions" option-label="label" option-value="value" class="w-44" />
      <Select v-model="filters.type" :options="typeOptions" option-label="label" option-value="value" class="w-44" />
      <InputText v-model="filters.search" placeholder="Title starts with…" class="w-64" />
      <span class="ml-auto rounded-full bg-gray-100 px-3 py-1.5 text-sm text-gray-700">
        <!-- The COUNT endpoint's number, never the pager's estimate. -->
        {{ total ?? '—' }} event{{ total === 1 ? '' : 's' }}
      </span>
    </div>

    <DataTable :value="items" :loading="loading" data-key="id" striped-rows class="text-sm">
      <template #empty>
        <p class="py-6 text-center text-sm text-gray-500">No events yet.</p>
      </template>

      <Column header="Event" :style="{ width: '320px' }">
        <template #body="{ data }: { data: BbdEvent }">
          <RouterLink
            :to="{ name: 'bbd-event-edit', params: { id: data.id } }"
            class="font-medium text-emerald-700 hover:underline"
          >
            {{ data.title }}
          </RouterLink>
          <span class="mt-0.5 block text-[11px] text-gray-500">{{ data.type }} · /{{ data.slug }}</span>
        </template>
      </Column>

      <Column header="When" :style="{ width: '220px' }">
        <template #body="{ data }: { data: BbdEvent }">
          <span class="tabular-nums text-gray-800">{{ when(data) }}</span>
          <!-- "venue to be confirmed" is the design's own wording for a date
               with no room booked, and is said rather than left blank. -->
          <span class="mt-0.5 block text-[11px] text-gray-500">
            {{ data.venue || 'venue to be confirmed' }}
          </span>
        </template>
      </Column>

      <Column header="Status" :style="{ width: '130px' }">
        <template #body="{ data }: { data: BbdEvent }">
          <Tag :severity="statusSeverity(data)" :value="data.status" />
          <!-- Why this matters on the LIST: schema.org needs a location, so an
               event with no venue ships no Event JSON-LD. An operator who does
               not know that cannot explain why one event is rich in search
               results and its neighbour is not. -->
          <span v-if="data.status === 'published' && !data.has_structured_data"
                class="mt-0.5 block text-[11px] text-amber-700">
            no venue — no Event markup
          </span>
        </template>
      </Column>

      <Column header="Announced" :style="{ width: '150px' }">
        <template #body="{ data }: { data: BbdEvent }">
          <span v-if="data.announced_at" class="text-xs text-gray-600">
            {{ new Date(data.announced_at).toLocaleDateString() }}
          </span>
          <span v-else-if="data.status === 'published'" class="text-xs font-medium text-amber-700">
            not yet
          </span>
          <span v-else class="text-xs text-gray-400">—</span>
        </template>
      </Column>

      <Column header="Actions" :style="{ width: '150px' }">
        <template #body="{ data }: { data: BbdEvent }">
          <div class="flex gap-1">
            <Button
              icon="pi pi-send"
              text
              rounded
              aria-label="Announce"
              v-tooltip.top="'Announce by email'"
              :disabled="data.status !== 'published'"
              @click="router.push({ name: 'bbd-announce', params: { id: data.id } })"
            />
            <Button
              icon="pi pi-pencil"
              text
              rounded
              aria-label="Edit"
              v-tooltip.top="'Edit'"
              @click="router.push({ name: 'bbd-event-edit', params: { id: data.id } })"
            />
            <Button
              icon="pi pi-trash"
              text
              rounded
              severity="danger"
              aria-label="Delete"
              v-tooltip.top="'Delete'"
              @click="pendingDelete = data"
            />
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
      header="Delete event"
      :loading="deleting"
      note="Anyone already emailed about it keeps their record, so recreating it would not mail them twice."
      @update:visible="pendingDelete = $event ? pendingDelete : null"
      @confirm="confirmDelete"
    >
      Delete <strong>{{ pendingDelete?.title }}</strong>?
    </ConfirmDeleteDialog>
  </div>
</template>
