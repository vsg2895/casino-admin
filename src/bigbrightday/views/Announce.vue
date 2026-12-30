<script setup lang="ts">
/**
 * "Announce event" — the only screen in this section that reaches real people
 * and cannot be undone.
 *
 * ── THE ORDER OF THE PAGE IS THE ORDER OF THE DECISION ─────────────────────
 *
 * Who it reaches, then whether the mailer works, then what it looks like,
 * then a test to one address, and only then the button. An operator who has
 * not seen the first four has no business pressing the fifth, so the button
 * is disabled until the campaign is actually sendable and the reason is
 * printed beside it rather than left as a silent grey rectangle.
 */
import { computed, ref, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Button from 'primevue/button'
import Message from 'primevue/message'
import InputText from 'primevue/inputtext'
import SelectButton from 'primevue/selectbutton'
import Dialog from 'primevue/dialog'
import { useToast } from 'primevue/usetoast'
import * as api from '@/bigbrightday/api'
import type { BbdAnnouncement, BbdEvent, BbdPreview } from '@shared/types/bigbrightday'

const route = useRoute()
const router = useRouter()
const toast = useToast()

const eventId = computed(() => Number(route.params.id))

const event = ref<BbdEvent | null>(null)
const info = ref<BbdAnnouncement | null>(null)
const preview = ref<BbdPreview | null>(null)
const loading = ref(true)
const previewing = ref(false)
const testing = ref(false)
const sending = ref(false)
const confirmOpen = ref(false)
const testEmail = ref('')

const kind = ref<'announcement' | 'reminder'>('announcement')
const kindOptions = [
  { label: 'Announcement', value: 'announcement' },
  { label: 'Reminder', value: 'reminder' },
]

/** How many of the interested people have NOT yet had this message. */
const outstanding = computed(() =>
  info.value === null ? 0 : Math.max(0, info.value.recipient_count - info.value.already_sent),
)

/*
 * Everything that has to be true before a blast is allowed, each with the
 * sentence an operator can act on. The button reads this list rather than a
 * boolean, so "why is it greyed out" is never a question.
 */
const blockers = computed<string[]>(() => {
  const i = info.value
  if (i === null) return ['Still loading.']

  const out: string[] = []

  if (! i.announceable && i.why_not) out.push(i.why_not)
  if (! i.mailer.ready) out.push(...i.mailer.problems)
  if (i.recipient_count === 0) {
    out.push(
      'Nobody on the list asked about this event type, so there is nobody to send to. '
      + 'Check the event’s type, or wait for subscribers.',
    )
  }

  return out
})

const canSend = computed(() => blockers.value.length === 0 && outstanding.value > 0)

async function load(): Promise<void> {
  loading.value = true

  try {
    const [e, a] = await Promise.all([
      api.getEvent(eventId.value),
      api.getAnnouncement(eventId.value, kind.value),
    ])

    event.value = e
    info.value = a
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not load this event.', life: 5000 })
  } finally {
    loading.value = false
  }
}

// Switching between the two messages re-reads the counts: the reminder's
// already-sent number is its own, and showing the announcement's beside it
// would be a figure describing a different send.
watch(kind, () => {
  preview.value = null
  void load()
})

onMounted(load)

async function doPreview(): Promise<void> {
  previewing.value = true

  try {
    preview.value = await api.previewAnnouncement(eventId.value, kind.value)
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not render the message.', life: 5000 })
  } finally {
    previewing.value = false
  }
}

async function doTest(): Promise<void> {
  if (testEmail.value.trim() === '') return

  testing.value = true

  try {
    const res = await api.testAnnouncement(eventId.value, testEmail.value.trim(), kind.value)
    toast.add({ severity: 'success', summary: 'Sent', detail: res.message, life: 6000 })
  } catch (e: unknown) {
    const detail =
      typeof e === 'object' && e !== null && 'response' in e
        ? ((e as { response?: { data?: { message?: string } } }).response?.data?.message
            ?? 'The test could not be sent.')
        : 'The test could not be sent.'
    toast.add({ severity: 'error', summary: 'Not sent', detail, life: 8000 })
  } finally {
    testing.value = false
  }
}

async function doAnnounce(): Promise<void> {
  sending.value = true

  try {
    const res = await api.announceEvent(eventId.value, kind.value)
    toast.add({ severity: 'success', summary: 'Queued', detail: res.message, life: 8000 })
    confirmOpen.value = false
    await load()
  } catch (e: unknown) {
    const detail =
      typeof e === 'object' && e !== null && 'response' in e
        ? ((e as { response?: { data?: { message?: string } } }).response?.data?.message
            ?? 'The announcement could not be queued.')
        : 'The announcement could not be queued.'
    toast.add({ severity: 'error', summary: 'Not sent', detail, life: 8000 })
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold text-gray-900">
          Announce{{ event ? `: ${event.title}` : '' }}
        </h2>
        <p class="text-sm text-gray-500">
          One email per person, ever. Anyone who already had this one is dropped by the send log,
          so pressing it twice cannot double-send.
        </p>
      </div>
      <Button label="Back" icon="pi pi-arrow-left" severity="secondary" outlined
              @click="router.push({ name: 'bbd-events' })" />
    </div>

    <div v-if="loading" class="py-20 text-center text-sm text-gray-400">Loading…</div>

    <div v-else class="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div class="space-y-4">

        <!-- 1. Which message -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="mb-2 text-sm font-semibold text-gray-800">Which message</h3>
          <SelectButton v-model="kind" :options="kindOptions" option-label="label" option-value="value" />
          <p class="mt-2 text-xs text-gray-500">
            The announcement goes out when a date is published. The reminder is the second message
            the subscribe form promises — it is also sent automatically by
            <code>bbd:send-reminders</code> seven days before the date.
          </p>
        </section>

        <!-- 2. Who it reaches -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="mb-3 text-sm font-semibold text-gray-800">Who it reaches</h3>
          <div class="grid grid-cols-3 gap-3 text-center">
            <div class="rounded-lg bg-gray-50 px-3 py-3">
              <p class="text-2xl font-semibold tabular-nums text-gray-900">{{ info?.recipient_count ?? 0 }}</p>
              <p class="text-[11px] text-gray-500">interested and confirmed</p>
            </div>
            <div class="rounded-lg bg-gray-50 px-3 py-3">
              <p class="text-2xl font-semibold tabular-nums text-gray-900">{{ info?.already_sent ?? 0 }}</p>
              <p class="text-[11px] text-gray-500">already had it</p>
            </div>
            <div class="rounded-lg bg-emerald-50 px-3 py-3">
              <p class="text-2xl font-semibold tabular-nums text-emerald-800">{{ outstanding }}</p>
              <p class="text-[11px] text-emerald-700">would be sent now</p>
            </div>
          </div>
          <p class="mt-3 text-xs text-gray-500">
            Confirmed subscribers only — an address that never pressed its confirmation link is
            never mailed — and only those who ticked
            <strong>{{ event?.type }}</strong>.
          </p>
        </section>

        <!-- 3. Can it send at all -->
        <section v-if="blockers.length" class="space-y-2">
          <Message v-for="(b, i) in blockers" :key="i" severity="warn" :closable="false" class="text-xs">
            {{ b }}
          </Message>
        </section>

        <!-- 4. Test to one address -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="mb-2 text-sm font-semibold text-gray-800">Send one test</h3>
          <p class="mb-3 text-xs text-gray-500">
            Through the <strong>same</strong> transport the blast uses — a test that went through a
            different mailer would prove nothing. It writes no log row, so testing never costs a
            subscriber their copy.
          </p>
          <div class="flex gap-2">
            <InputText v-model="testEmail" placeholder="you@example.com" class="flex-1" />
            <Button label="Send test" icon="pi pi-send" severity="secondary" outlined
                    :loading="testing" :disabled="!info?.mailer.ready" @click="doTest" />
          </div>
        </section>

        <!-- 5. The press -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="mb-2 text-sm font-semibold text-gray-800">Send it</h3>
          <p class="mb-3 text-xs text-gray-500">
            This cannot be recalled once the queue starts draining.
          </p>
          <Button
            :label="`Announce to ${outstanding} ${outstanding === 1 ? 'person' : 'people'}`"
            icon="pi pi-megaphone"
            :disabled="!canSend"
            @click="confirmOpen = true"
          />
          <p v-if="!canSend && blockers.length === 0" class="mt-2 text-xs text-gray-500">
            Everyone interested has already had this one.
          </p>
        </section>
      </div>

      <!-- Preview -->
      <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div class="mb-3 flex items-center justify-between gap-3">
          <h3 class="text-sm font-semibold text-gray-800">Preview</h3>
          <Button label="Render" icon="pi pi-eye" size="small" severity="secondary" outlined
                  :loading="previewing" @click="doPreview" />
        </div>

        <p v-if="preview" class="mb-2 text-xs text-gray-600">
          Subject: <strong>{{ preview.subject }}</strong>
        </p>
        <!-- Said out loud: a preview rendered against a stand-in has a dead
             unsubscribe link, which is exactly the fault this screen is for. -->
        <Message v-if="preview?.uses_stand_in" severity="info" :closable="false" class="mb-2 text-xs">
          Rendered against a stand-in reader, because the list is empty. The unsubscribe link in
          this preview goes nowhere; in a real send it is that person's own.
        </Message>
        <p v-else-if="preview?.rendered_for" class="mb-2 text-[11px] text-gray-500">
          Rendered for {{ preview.rendered_for }} — the links below are that subscriber's real ones.
        </p>

        <iframe
          v-if="preview?.html"
          :srcdoc="preview.html"
          class="h-[640px] w-full rounded-lg border border-gray-200"
          title="Message preview"
          sandbox=""
        />
        <p v-else class="py-20 text-center text-sm text-gray-400">
          Press Render to see exactly what a reader gets.
        </p>
      </section>
    </div>

    <Dialog v-model:visible="confirmOpen" modal header="Send this announcement?" :style="{ width: '32rem' }">
      <p class="text-sm text-gray-700">
        This queues <strong>{{ outstanding }}</strong>
        {{ outstanding === 1 ? 'message' : 'messages' }} to confirmed subscribers who asked about
        <strong>{{ event?.type }}</strong> events.
      </p>
      <p class="mt-2 text-sm text-gray-500">
        It cannot be recalled. Anyone who already had this message is dropped by the send log, so
        nobody receives it twice.
      </p>
      <template #footer>
        <Button label="Cancel" text :disabled="sending" @click="confirmOpen = false" />
        <Button label="Send now" icon="pi pi-megaphone" severity="danger" :loading="sending" @click="doAnnounce" />
      </template>
    </Dialog>
  </div>
</template>
