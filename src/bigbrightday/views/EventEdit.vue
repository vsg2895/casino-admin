<script setup lang="ts">
/**
 * Create or edit one event. ONE component for both, like the bonus-template
 * editor — the fields are identical and two files would drift.
 *
 * THE SLUG IS NOT A FIELD. It is derived from the title once, on create, and
 * is then permanent: it is in the public path AND in every link this company
 * has already emailed, so an editable slug is a way to break a link somebody
 * is holding. The screen shows it, read-only, so nobody goes looking for it.
 */
import { computed, reactive, ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import InputText from 'primevue/inputtext'
import Textarea from 'primevue/textarea'
import Select from 'primevue/select'
import DatePicker from 'primevue/datepicker'
import Button from 'primevue/button'
import Message from 'primevue/message'
import { useToast } from 'primevue/usetoast'
import axios from 'axios'
import * as api from '@/bigbrightday/api'
import type { BbdEventPayload, BbdEventStatus } from '@shared/types/bigbrightday'
import type { ErrorResponse } from '@shared/types/api'

const route = useRoute()
const router = useRouter()
const toast = useToast()

const eventId = computed<number | null>(() => {
  const raw = route.params.id
  return raw === undefined ? null : Number(raw)
})
const isNew = computed(() => eventId.value === null)

const loading = ref(true)
const saving = ref(false)
const slug = ref<string>('')
const announcedAt = ref<string | null>(null)
const fieldErrors = ref<Record<string, string>>({})

const form = reactive({
  title: '',
  type: 'Public',
  description: '',
  starts_at: null as Date | null,
  venue: '',
  image_path: '',
  status: 'draft' as BbdEventStatus,
})

const typeOptions = ['Public', 'Family', 'Music', 'Business'].map((t) => ({ label: t, value: t }))

const statusOptions = [
  { label: 'Draft — invisible on the site', value: 'draft' },
  { label: 'Published — public and announceable', value: 'published' },
  { label: 'Cancelled — stays visible, marked off', value: 'cancelled' },
]

/*
 * The floor under the picker is MIDNIGHT TODAY, not this instant.
 *
 * PrimeVue applies `minDate` to the TIME SPINNERS as well as to the calendar,
 * so a floor at the current minute makes every earlier hour of today
 * unreachable and the hour's down arrow simply dead. Midnight keeps the part
 * that is a rule — a past DAY stays unselectable on a create — and hands back
 * the whole 24 hours. This is the same fix the one-off schedule picker needed.
 */
const minDate = computed<Date | undefined>(() => {
  if (! isNew.value) return undefined

  const d = new Date()
  d.setHours(0, 0, 0, 0)

  return d
})

const inPast = computed(() => form.starts_at !== null && form.starts_at.getTime() <= Date.now())

function err(field: string): string | undefined {
  return fieldErrors.value[field]
}

onMounted(async () => {
  if (isNew.value) {
    loading.value = false

    return
  }

  try {
    const e = await api.getEvent(eventId.value as number)

    form.title = e.title
    form.type = e.type
    form.description = e.description ?? ''
    form.starts_at = new Date(e.starts_at)
    form.venue = e.venue ?? ''
    form.image_path = ''
    form.status = e.status
    slug.value = e.slug
    announcedAt.value = e.announced_at
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not load that event.', life: 5000 })
  } finally {
    loading.value = false
  }
})

function payload(): BbdEventPayload {
  return {
    title: form.title.trim(),
    type: form.type,
    description: form.description.trim() || null,
    // The API takes ISO-8601; the picker works in local time and the server
    // stores app-timezone, so the offset has to travel with it.
    starts_at: form.starts_at ? form.starts_at.toISOString() : '',
    venue: form.venue.trim() || null,
    image_path: form.image_path.trim() || null,
    status: form.status,
  }
}

async function save(): Promise<void> {
  fieldErrors.value = {}
  saving.value = true

  try {
    const saved = isNew.value
      ? await api.createEvent(payload())
      : await api.updateEvent(eventId.value as number, payload())

    slug.value = saved.slug
    announcedAt.value = saved.announced_at

    toast.add({
      severity: 'success',
      summary: 'Saved',
      detail: isNew.value ? `“${saved.title}” created.` : 'Event updated.',
      life: 3000,
    })

    // A create has to leave the create route, or saving again would make a
    // second event rather than editing the first.
    if (isNew.value) {
      await router.replace({ name: 'bbd-event-edit', params: { id: saved.id } })
    }
  } catch (e: unknown) {
    if (axios.isAxiosError(e) && e.response?.status === 422) {
      const data = e.response.data as ErrorResponse

      for (const [field, messages] of Object.entries(data.errors ?? {})) {
        fieldErrors.value[field] = messages[0] ?? ''
      }

      toast.add({ severity: 'warn', summary: 'Check the form', detail: data.message, life: 5000 })
    } else {
      toast.add({ severity: 'error', summary: 'Error', detail: 'Could not save.', life: 5000 })
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold text-gray-900">
          {{ isNew ? 'New event' : form.title || 'Event' }}
        </h2>
        <p v-if="slug" class="text-xs text-gray-500">
          /events/{{ slug }} — fixed once created, because it is in every link already emailed.
        </p>
      </div>
      <div class="flex gap-2">
        <Button label="Back" icon="pi pi-arrow-left" severity="secondary" outlined
                @click="router.push({ name: 'bbd-events' })" />
        <Button label="Save" icon="pi pi-check" :loading="saving" @click="save" />
      </div>
    </div>

    <div v-if="loading" class="py-20 text-center text-sm text-gray-400">Loading…</div>

    <div v-else class="max-w-3xl space-y-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <Message v-if="announcedAt" severity="info" :closable="false" class="text-xs">
        This event was announced on {{ new Date(announcedAt).toLocaleString() }}. Editing it now does
        <strong>not</strong> re-send anything — everyone who had the announcement keeps it, and
        nobody is told about the change.
      </Message>

      <div>
        <label class="mb-1 block text-xs font-medium text-gray-600">Title</label>
        <InputText v-model="form.title" fluid maxlength="160" placeholder="Spring Picnic Day" />
        <p v-if="err('title')" class="mt-1 text-xs text-red-600">{{ err('title') }}</p>
      </div>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label class="mb-1 block text-xs font-medium text-gray-600">Type</label>
          <Select v-model="form.type" :options="typeOptions" option-label="label" option-value="value" fluid />
          <p class="mt-1 text-xs text-gray-500">
            Decides who hears about it — only subscribers who ticked this type are mailed.
          </p>
          <p v-if="err('type')" class="mt-1 text-xs text-red-600">{{ err('type') }}</p>
        </div>

        <div>
          <label class="mb-1 block text-xs font-medium text-gray-600">Status</label>
          <Select v-model="form.status" :options="statusOptions" option-label="label" option-value="value" fluid />
          <p v-if="err('status')" class="mt-1 text-xs text-red-600">{{ err('status') }}</p>
        </div>
      </div>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label class="mb-1 block text-xs font-medium text-gray-600">Starts at</label>
          <DatePicker v-model="form.starts_at" show-time hour-format="24" :min-date="minDate" fluid />
          <p v-if="err('starts_at')" class="mt-1 text-xs text-red-600">{{ err('starts_at') }}</p>
          <p v-else-if="inPast && !isNew" class="mt-1 text-xs text-amber-700">
            This date has passed. That is allowed on an edit — a past event still has a record —
            but it will not appear in the public listing and cannot be announced.
          </p>
        </div>

        <div>
          <label class="mb-1 block text-xs font-medium text-gray-600">Venue</label>
          <InputText v-model="form.venue" fluid maxlength="200" placeholder="Riverside Park, Somerton" />
          <!-- Stated here because it is not guessable: an empty venue is a real
               state the design names, AND it is what decides whether the page
               can emit Event structured data. -->
          <p class="mt-1 text-xs text-gray-500">
            Leave empty for “venue to be confirmed”. Until it is filled in, the page emits no
            <strong>Event</strong> markup — search engines require a location.
          </p>
          <p v-if="err('venue')" class="mt-1 text-xs text-red-600">{{ err('venue') }}</p>
        </div>
      </div>

      <div>
        <label class="mb-1 block text-xs font-medium text-gray-600">Description</label>
        <Textarea v-model="form.description" rows="5" fluid maxlength="4000"
                  placeholder="Blankets on the grass, live acoustic sets and games for children." />
        <p v-if="err('description')" class="mt-1 text-xs text-red-600">{{ err('description') }}</p>
      </div>
    </div>
  </div>
</template>
