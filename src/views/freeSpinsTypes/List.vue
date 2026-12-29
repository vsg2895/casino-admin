<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import InputText from 'primevue/inputtext'
import Textarea from 'primevue/textarea'
import Tag from 'primevue/tag'
import Message from 'primevue/message'
import { useToast } from 'primevue/usetoast'
import axios from 'axios'
import * as api from '@/api/freeSpinsTypes'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import type { FreeSpinsType } from '@shared/types/freeSpinsType'
import type { ErrorResponse } from '@shared/types/api'

/**
 * Free Spins Types — the vocabulary a free-spin offer and a promotion template
 * both speak.
 *
 * Three things point at one of these rows: a special offer marked "Is Free Spin
 * Offer", the snapshot on a subscriber who signed up from that offer's page, and
 * a promotion template's targeting. That shared identity is why it is a list of
 * rows rather than a free-text field — "100 free spins", "100 Free Spins" and
 * "100 FS" typed into three places cannot be matched against each other.
 *
 * GLOBAL, like Bonus Categories, and for the same reason: what a bonus gives is
 * a property of the offer, not of the domain showing it. Nothing public renders
 * a type, so there is no site scoping and no cache to flush.
 *
 * ── THE ONE THING THIS SCREEN HAS TO GET RIGHT ─────────────────────────────
 *
 * Telling an operator, BEFORE they press delete, that a type is in use and by
 * what. The database refuses the delete either way (all four foreign keys are
 * restrictOnDelete), so nothing can be orphaned — but a refusal arriving as an
 * error after the fact is not an answer. Every row carries its own breakdown of
 * what references it, the delete button is disabled where there is one, and the
 * dialog names each kind.
 */

const toast = useToast()
const items = ref<FreeSpinsType[]>([])
const loading = ref(false)

const showDialog = ref(false)
const editingId = ref<number | null>(null)
const saving = ref(false)
const deleting = ref<FreeSpinsType | null>(null)

const form = ref({
  name: '',
  description: '' as string | null,
})

/** Is anything pointing at this type? The same question the API answers on delete. */
function referenceTotal(row: FreeSpinsType): number {
  return Object.values(row.references ?? {}).reduce((sum, n) => sum + n, 0)
}

/**
 * "3 special offers, 1 bonus template" — the breakdown, not a total.
 *
 * Pluralised per clause because the clauses are counted independently, and
 * "1 special offers" reads as a bug in the sentence rather than a fact about
 * the data. The server builds the same string for its refusal message; this one
 * exists so the screen can say it before anybody tries.
 */
function referenceSummary(row: FreeSpinsType): string {
  return Object.entries(row.references ?? {})
    .map(([label, count]) => `${count} ${label}${count === 1 ? '' : 's'}`)
    .join(', ')
}

const dialogHeader = computed(() => (editingId.value === null ? 'New free spins type' : 'Edit free spins type'))

async function reload(): Promise<void> {
  loading.value = true
  try {
    items.value = await api.listFreeSpinsTypes()
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not load the free spins types.', life: 4000 })
  } finally {
    loading.value = false
  }
}

function openCreate(): void {
  editingId.value = null
  form.value = { name: '', description: '' }
  showDialog.value = true
}

function openEdit(row: FreeSpinsType): void {
  editingId.value = row.id
  form.value = { name: row.name, description: row.description }
  showDialog.value = true
}

async function save(): Promise<void> {
  if (!form.value.name.trim()) {
    toast.add({ severity: 'warn', summary: 'Name required', detail: 'Give the type a name.', life: 3000 })
    return
  }
  saving.value = true
  try {
    if (editingId.value === null) {
      await api.createFreeSpinsType({ ...form.value })
    } else {
      await api.updateFreeSpinsType(editingId.value, { ...form.value })
    }
    showDialog.value = false
    await reload()
  } catch (e: unknown) {
    // The name can be rejected as a duplicate, and that is the one error worth
    // quoting verbatim: the server's message names the collision and tells the
    // operator to rename the other one instead.
    const data = axios.isAxiosError(e) ? (e.response?.data as ErrorResponse | undefined) : undefined
    toast.add({
      severity: 'error',
      summary: 'Error',
      detail: data?.errors?.name?.[0] ?? data?.message ?? 'Could not save that type.',
      life: 5000,
    })
  } finally {
    saving.value = false
  }
}

async function confirmDelete(): Promise<void> {
  const row = deleting.value
  if (!row) return
  try {
    const { message } = await api.deleteFreeSpinsType(row.id)
    toast.add({ severity: 'success', summary: 'Deleted', detail: message, life: 5000 })
    deleting.value = null
    await reload()
  } catch (e: unknown) {
    /*
     * A 409 means something started pointing at this type between the page
     * loading and the button being pressed — another operator filing an offer
     * under it, say. The server's message names what is in the way, so it is
     * shown verbatim and the list is reloaded so the row's own breakdown
     * catches up.
     */
    const data = axios.isAxiosError(e) ? (e.response?.data as { message?: string } | undefined) : undefined
    toast.add({
      severity: 'error',
      summary: 'Still in use',
      detail: data?.message ?? 'Could not delete that type.',
      life: 8000,
    })
    deleting.value = null
    await reload()
  }
}

onMounted(() => {
  void reload()
})
</script>

<template>
  <div>
    <div class="mb-4 flex items-center justify-between gap-4">
      <div>
        <h1 class="text-xl font-semibold text-gray-900">Free Spins Types</h1>
        <p class="mt-1 text-sm text-gray-500">
          The kinds of free-spin offer — "100 free spins", "50 free spins". A special offer marked
          <strong>Is Free Spin Offer</strong> carries one, it is recorded against anybody who subscribes from that
          offer's page, and a promotion template can be aimed at it.
        </p>
      </div>
      <Button label="New type" icon="pi pi-plus" @click="openCreate" />
    </div>

    <!-- Not a note about this screen — a note about what a type DOES, which is
         the thing an operator has to understand before adding one. The list
         itself is self-evident. -->
    <Message severity="secondary" :closable="false" class="mb-4">
      Nothing here is shown on a public site. These rows exist so an offer, a subscriber's record and a template can
      all point at the same thing — rename one and every reference follows.
    </Message>

    <DataTable :value="items" :loading="loading" data-key="id" striped-rows class="text-sm">
      <template #empty>
        <p class="py-6 text-center text-sm text-gray-500">
          No free spins types yet. Add one before marking an offer as a free-spin offer.
        </p>
      </template>

      <Column header="Name" :style="{ width: '240px' }">
        <template #body="{ data }: { data: FreeSpinsType }">
          <span class="font-medium text-gray-900">{{ data.name }}</span>
        </template>
      </Column>

      <Column header="Description">
        <template #body="{ data }: { data: FreeSpinsType }">
          <span v-if="data.description" class="text-gray-700">{{ data.description }}</span>
          <span v-else class="text-gray-300">—</span>
        </template>
      </Column>

      <!-- WHAT POINTS AT IT. The column exists so "why can I not delete this?"
           is answered on the row rather than by a failed request. -->
      <Column header="In use by" :style="{ width: '260px' }">
        <template #body="{ data }: { data: FreeSpinsType }">
          <template v-if="referenceTotal(data) > 0">
            <Tag severity="info" :value="referenceSummary(data)" class="whitespace-normal text-left" />
          </template>
          <span v-else class="text-xs text-gray-400">nothing — free to delete</span>
        </template>
      </Column>

      <Column header="Actions" :style="{ width: '120px' }">
        <template #body="{ data }: { data: FreeSpinsType }">
          <div class="flex gap-1">
            <Button icon="pi pi-pencil" text rounded aria-label="Edit" v-tooltip.top="'Edit'" @click="openEdit(data)" />
            <!-- Disabled rather than hidden: a missing button is a question, a
                 disabled one with a reason is an answer. -->
            <Button
              icon="pi pi-trash"
              text
              rounded
              severity="danger"
              aria-label="Delete"
              :disabled="referenceTotal(data) > 0"
              v-tooltip.top="
                referenceTotal(data) > 0
                  ? `In use by ${referenceSummary(data)} — point those at another type first`
                  : 'Delete'
              "
              @click="deleting = data"
            />
          </div>
        </template>
      </Column>
    </DataTable>

    <Dialog
      :visible="showDialog"
      :header="dialogHeader"
      modal
      :style="{ width: '32rem' }"
      @update:visible="showDialog = $event"
    >
      <div class="flex flex-col gap-4 pt-1">
        <div>
          <label for="fst-name" class="mb-1 block text-sm font-medium text-gray-700">Name</label>
          <InputText id="fst-name" v-model="form.name" class="w-full" placeholder="100 free spins" maxlength="120" />
          <p class="mt-1 text-xs text-gray-500">
            How it reads in the offer form and in a template's targeting. Must be unique.
          </p>
        </div>

        <div>
          <label for="fst-description" class="mb-1 block text-sm font-medium text-gray-700">
            Description <span class="font-normal text-gray-400">(optional)</span>
          </label>
          <Textarea id="fst-description" v-model="form.description" class="w-full" rows="3" maxlength="500" auto-resize />
          <p class="mt-1 text-xs text-gray-500">
            A note for whoever picks this a year from now. Not shown anywhere public.
          </p>
        </div>

        <!-- Renaming is SAFE and saying so matters: an operator who assumes
             otherwise creates a second type and splits the targeting in half. -->
        <Message v-if="editingId !== null" severity="secondary" :closable="false">
          Renaming is safe. Every offer, subscriber record and template points at this row by id, so they all follow the
          new name.
        </Message>
      </div>

      <template #footer>
        <Button label="Cancel" text @click="showDialog = false" />
        <Button
          :label="editingId ? 'Save' : 'Create type'"
          icon="pi pi-check"
          :loading="saving"
          @click="save"
        />
      </template>
    </Dialog>

    <ConfirmDeleteDialog
      :visible="deleting !== null"
      header="Delete free spins type"
      note="Nothing points at it, so nothing else changes. To reword it, edit it instead — renaming is safe and every reference follows."
      @update:visible="deleting = null"
      @confirm="confirmDelete"
    >
      <p>Delete <strong>{{ deleting?.name }}</strong>?</p>
    </ConfirmDeleteDialog>
  </div>
</template>
