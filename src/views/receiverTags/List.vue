<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import InputText from 'primevue/inputtext'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import Tag from 'primevue/tag'
import { useToast } from 'primevue/usetoast'
import {
  listReceiverTags,
  createReceiverTag,
  updateReceiverTag,
  deleteReceiverTag,
} from '@/api/receiverTags'
import type { ReceiverTag } from '@shared/types/receiverTag'

const toast = useToast()

const items = ref<ReceiverTag[]>([])
const loading = ref(false)

interface FormState {
  id: number | null
  name: string
  description: string
}

const blankForm = (): FormState => ({ id: null, name: '', description: '' })

const form = reactive<FormState>(blankForm())
const dialogOpen = ref(false)
const saving = ref(false)
const isEdit = computed(() => form.id !== null)
const canSave = computed(() => form.name.trim().length > 0)

const deleting = ref<ReceiverTag | null>(null)
const deleteLoading = ref(false)

/**
 * The slug the API will derive, shown live while typing.
 *
 * Not cosmetic: uniqueness is judged on the slug, so "Black Friday" collides
 * with an existing "black-friday" and the operator should see why before the
 * save fails rather than after.
 */
const previewSlug = computed(() =>
  form.name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64),
)

async function load(): Promise<void> {
  loading.value = true
  try {
    items.value = await listReceiverTags()
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not load tags.', life: 4000 })
  } finally {
    loading.value = false
  }
}

function openCreate(): void {
  Object.assign(form, blankForm())
  dialogOpen.value = true
}

function openEdit(tag: ReceiverTag): void {
  Object.assign(form, { id: tag.id, name: tag.name, description: tag.description ?? '' })
  dialogOpen.value = true
}

async function save(): Promise<void> {
  saving.value = true
  try {
    const payload = {
      name: form.name.trim(),
      description: form.description.trim() || null,
    }

    if (form.id === null) {
      await createReceiverTag(payload)
    } else {
      await updateReceiverTag(form.id, payload)
    }

    dialogOpen.value = false
    await load()
    toast.add({ severity: 'success', summary: 'Saved', life: 2500 })
  } catch (e: unknown) {
    const message =
      (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
      'Could not save the tag.'
    toast.add({ severity: 'error', summary: 'Error', detail: message, life: 5000 })
  } finally {
    saving.value = false
  }
}

async function confirmDelete(): Promise<void> {
  if (!deleting.value) return
  deleteLoading.value = true
  try {
    await deleteReceiverTag(deleting.value.id)
    deleting.value = null
    await load()
    toast.add({ severity: 'success', summary: 'Tag deleted', life: 2500 })
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not delete the tag.', life: 4000 })
  } finally {
    deleteLoading.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="space-y-6">
    <section class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 class="text-xl font-semibold text-indigo-500">Receiver tags</h2>
        <p class="mt-1 max-w-3xl text-sm text-gray-500">
          Labels for the global address lists — Custom Receivers and Warmup. Apply them when you
          import a file, then point a schedule at one to mail that batch on its own. A tag only ever
          makes an audience smaller: opt-outs, suppressions and cooldowns still apply on top.
        </p>
      </div>
      <Button label="New tag" icon="pi pi-plus" @click="openCreate" />
    </section>

    <section class="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
      <DataTable :value="items" :loading="loading" striped-rows :pt="{ root: { class: 'text-sm' } }">
        <template #empty>
          <div class="py-10 text-center text-sm text-gray-400">
            No tags yet. Create one, then choose it on a Custom Receivers or Warmup import.
          </div>
        </template>

        <Column header="Tag">
          <template #body="{ data }: { data: ReceiverTag }">
            <div class="font-medium text-gray-900">{{ data.name }}</div>
            <div class="font-mono text-xs text-gray-400">{{ data.slug }}</div>
          </template>
        </Column>

        <Column header="Description">
          <template #body="{ data }: { data: ReceiverTag }">
            <span class="text-gray-600">{{ data.description ?? '—' }}</span>
          </template>
        </Column>

        <!--
          Per list, not just a total: the same tag is often on a Mailgun import
          and a warmup import, and a schedule only ever mails one of the three.
          A single number would hide which part of it is reachable.
        -->
        <Column header="Addresses" :style="{ width: '320px' }">
          <template #body="{ data }: { data: ReceiverTag }">
            <div v-if="data.counts.total === 0" class="text-gray-400">
              Not applied to anything yet
            </div>
            <div v-else class="flex flex-wrap gap-1">
              <Tag
                v-if="data.counts.mailgun_receivers"
                :value="`Mailgun ${data.counts.mailgun_receivers.toLocaleString()}`"
                severity="info"
              />
              <Tag
                v-if="data.counts.sendgrid_receivers"
                :value="`SendGrid ${data.counts.sendgrid_receivers.toLocaleString()}`"
                severity="info"
              />
              <Tag
                v-if="data.counts.warmup_emails"
                :value="`Warmup ${data.counts.warmup_emails.toLocaleString()}`"
                severity="warn"
              />
            </div>
          </template>
        </Column>

        <Column header="Actions" :style="{ width: '120px' }">
          <template #body="{ data }: { data: ReceiverTag }">
            <Button icon="pi pi-pencil" text size="small" v-tooltip="'Edit'" @click="openEdit(data)" />
            <Button
              icon="pi pi-trash"
              text
              severity="danger"
              size="small"
              v-tooltip="'Delete'"
              @click="deleting = data"
            />
          </template>
        </Column>
      </DataTable>
    </section>

    <Dialog
      :visible="dialogOpen"
      modal
      :header="isEdit ? 'Edit tag' : 'New tag'"
      :style="{ width: '480px' }"
      @update:visible="dialogOpen = $event"
    >
      <div class="space-y-4">
        <div>
          <label class="mb-1 block text-sm font-medium text-gray-700">Name</label>
          <InputText v-model="form.name" class="w-full" placeholder="Black Friday" />
          <p v-if="previewSlug" class="mt-1 text-xs text-gray-500">
            Saved as <span class="font-mono">{{ previewSlug }}</span
            >. Two names that reduce to the same thing are the same tag.
          </p>
        </div>

        <div>
          <label class="mb-1 block text-sm font-medium text-gray-700">
            Description <span class="text-gray-400">(optional)</span>
          </label>
          <InputText
            v-model="form.description"
            class="w-full"
            placeholder="Imported from the November supplier list"
          />
        </div>
      </div>

      <template #footer>
        <Button label="Cancel" text @click="dialogOpen = false" />
        <Button
          :label="isEdit ? 'Save' : 'Create'"
          :loading="saving"
          :disabled="!canSave"
          @click="save"
        />
      </template>
    </Dialog>

    <Dialog
      :visible="deleting !== null"
      modal
      header="Delete tag"
      :style="{ width: '440px' }"
      @update:visible="deleting = null"
    >
      <p class="text-sm text-gray-700">
        Delete <strong>{{ deleting?.name }}</strong
        >?
      </p>
      <!--
        Said plainly, because the opposite is the natural fear: deleting a tag
        is not deleting a list.
      -->
      <p class="mt-2 text-sm text-gray-500">
        The {{ (deleting?.counts.total ?? 0).toLocaleString() }} address(es) carrying it stay on
        their lists — only the label goes. Any schedule filtering by this tag will go back to
        mailing its whole list.
      </p>
      <template #footer>
        <Button label="Cancel" text @click="deleting = null" />
        <Button label="Delete" severity="danger" :loading="deleteLoading" @click="confirmDelete" />
      </template>
    </Dialog>
  </div>
</template>
