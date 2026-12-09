<script setup lang="ts">
/**
 * The Bonus Template editor — create and edit, one component.
 *
 * Laid out like the Promotion Email editor it is modelled on: the form on the
 * left, a live preview of the real mailable on the right, rendered by the same
 * service the scheduler sends through. What you see here is what gets sent.
 *
 * ── Three things this screen has to teach, because getting them wrong is
 *    expensive and silent ────────────────────────────────────────────────────
 *
 *  1. BRAND ≠ AUDIENCE. "Brand" supplies the from name, from address, palette
 *     and footer. "Who receives it" defaults to every site in the network. A
 *     Winpalack-branded campaign mails roulettingo's list under Winpalack's
 *     name, deliberately. Two panels, never one.
 *
 *  2. THE BONUS IS FROZEN. Saving the form does not re-read the offer, so copy
 *     that has already reached half a list cannot be rewritten underneath it.
 *     "Refresh from bonus" is the deliberate way to take new values, and it
 *     only affects people not yet sent to.
 *
 *  3. THE DELAY IS MEASURED FROM VERIFICATION, not from activation, and each
 *     address is mailed once ever — so a running campaign cannot be used to
 *     send a second message to the same people.
 *
 * The campaign is created PAUSED. Activation is a separate button that refuses
 * an incomplete campaign and stamps the backfill line.
 */
import { ref, reactive, computed, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import InputText from 'primevue/inputtext'
import InputNumber from 'primevue/inputnumber'
import Textarea from 'primevue/textarea'
import Select from 'primevue/select'
import MultiSelect from 'primevue/multiselect'
import ToggleSwitch from 'primevue/toggleswitch'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import Message from 'primevue/message'
import Tag from 'primevue/tag'
import { useToast } from 'primevue/usetoast'
import axios from 'axios'
import * as api from '@/api/bonusTemplates'
import { useSitesStore } from '@/stores/sitesStore'
import type {
  BonusTemplate,
  BonusTemplateAudience,
  BonusTemplateBonusOption,
  BonusTemplateScope,
  UpsertBonusTemplatePayload,
} from '@shared/types/bonusTemplate'
import type { ErrorResponse } from '@shared/types/api'

const route = useRoute()
const router = useRouter()
const toast = useToast()
const sitesStore = useSitesStore()

/** Null on the create route. Everything that needs a saved row checks this. */
const templateId = ref<number | null>(
  route.params.id === undefined ? null : Number(route.params.id),
)
const isNew = computed(() => templateId.value === null)

const loading = ref(true)
const saving = ref(false)
const fieldErrors = ref<Record<string, string>>({})

const stored = ref<BonusTemplate | null>(null)
const bonuses = ref<BonusTemplateBonusOption[]>([])

// Live preview
const previewHtml = ref('')
const previewLoading = ref(false)
const previewError = ref('')

// Send-test dialog
const showTest = ref(false)
const testEmail = ref('')
const testName = ref('')
const testSending = ref(false)

// Refusal reasons from a blocked activation.
const blockers = ref<string[]>([])

/*
 * Placeholder names as LITERALS in script, not in the template.
 *
 * Vue closes an interpolation at the first `}}`, so `{{ '{{bonus_code}}' }}`
 * parses as `'{{bonus_code` and fails vue-tsc. Every brace literal on this
 * screen therefore lives here. (Learned the hard way on the Operator screen.)
 */
const PH = {
  siteName: '{{site_name}}',
  siteUrl: '{{site_url}}',
  email: '{{email}}',
  year: '{{year}}',
  unsubscribe: '{{unsubscribe_url}}',
  bonusTitle: '{{bonus_title}}',
  bonusAmount: '{{bonus_amount}}',
  bonusCode: '{{bonus_code}}',
  bonusWagering: '{{bonus_wagering}}',
  bonusMinDeposit: '{{bonus_min_deposit}}',
  bonusMaxCashout: '{{bonus_max_cashout}}',
  bonusExpiry: '{{bonus_expiry}}',
  bonusUrl: '{{bonus_url}}',
  bonusTerms: '{{bonus_terms}}',
} as const

const GENERAL_PLACEHOLDERS = [PH.siteName, PH.siteUrl, PH.email, PH.year, PH.unsubscribe].join(', ')

const BONUS_PLACEHOLDERS = [
  PH.bonusTitle,
  PH.bonusAmount,
  PH.bonusCode,
  PH.bonusWagering,
  PH.bonusMinDeposit,
  PH.bonusMaxCashout,
  PH.bonusExpiry,
  PH.bonusUrl,
  PH.bonusTerms,
].join(', ')

const form = reactive<{
  name: string
  site_id: number | null
  bonus_id: number | null
  subject: string
  preheader: string
  from_name: string
  from_email: string
  body: string
  audience: BonusTemplateAudience
  recipient_scope: BonusTemplateScope
  recipient_site_ids: number[]
  delay_days: number
  include_existing: boolean
}>({
  name: '',
  site_id: null,
  bonus_id: null,
  subject: '',
  preheader: '',
  from_name: '',
  from_email: '',
  body: '',
  audience: 'newsletter',
  recipient_scope: 'all_sites',
  recipient_site_ids: [],
  delay_days: 3,
  include_existing: false,
})

const audienceOptions: { label: string; value: BonusTemplateAudience; hint: string }[] = [
  { label: 'Newsletter subscribers', value: 'newsletter', hint: 'People who confirmed a newsletter signup.' },
  { label: 'Registered members', value: 'users', hint: 'Forum accounts with a verified email address.' },
  { label: 'Both', value: 'both', hint: 'Someone who is both still receives it only once.' },
]

const scopeOptions: { label: string; value: BonusTemplateScope }[] = [
  { label: 'Every site in the network', value: 'all_sites' },
  { label: 'Only the sites I choose', value: 'selected_sites' },
]

const siteOptions = computed(() =>
  sitesStore.sites.map((s) => ({ label: s.name, value: s.id as number })),
)

const bonusOptions = computed(() => [
  { label: 'No bonus — write the offer by hand', value: null as number | null },
  ...bonuses.value.map((b) => ({
    label: b.bonus_category ? `${b.title} — ${b.bonus_category.name}` : b.title,
    value: b.id as number | null,
  })),
])

/** The offer currently picked, for the field table under the picker. */
const pickedBonus = computed(
  () => bonuses.value.find((b) => b.id === form.bonus_id) ?? null,
)

/**
 * What the `{{bonus_*}}` placeholders will actually resolve to.
 *
 * Read from the SAVED snapshot when there is one, and from the live offer only
 * for a campaign that does not exist yet — which is exactly the rule the server
 * applies. Showing the live offer for a saved campaign would promise values it
 * is not going to send.
 */
const snapshotRows = computed<{ label: string; placeholder: string; value: string }[]>(() => {
  const snap = stored.value?.bonus_snapshot
  const live = pickedBonus.value
  const from = (key: string, liveValue: string | null | undefined): string => {
    if (!isNew.value && snap) return String((snap as Record<string, unknown>)[key] ?? '')
    return liveValue ?? ''
  }

  return [
    { label: 'Title', placeholder: PH.bonusTitle, value: from('title', live?.title) },
    { label: 'Amount', placeholder: PH.bonusAmount, value: from('bonuses', live?.bonuses) },
    { label: 'Code', placeholder: PH.bonusCode, value: from('bonus_code', live?.bonus_code) },
    { label: 'Wagering', placeholder: PH.bonusWagering, value: from('wagering_requirement', live?.wagering_requirement) },
    { label: 'Min deposit', placeholder: PH.bonusMinDeposit, value: from('min_deposit', live?.min_deposit) },
    { label: 'Max cashout', placeholder: PH.bonusMaxCashout, value: from('max_cashout', live?.max_cashout) },
    { label: 'Expires', placeholder: PH.bonusExpiry, value: from('expires_at', live?.expires_at) },
    { label: 'Offer link', placeholder: PH.bonusUrl, value: from('affiliate_url', live?.affiliate_url) },
  ]
})

/** An empty field renders as an empty string — never filler. Say so. */
const emptySnapshotFields = computed(() =>
  snapshotRows.value.filter((r) => r.value.trim() === '').map((r) => r.label),
)

const brandName = computed(
  () => sitesStore.sites.find((s) => s.id === form.site_id)?.name ?? 'the chosen brand',
)

const fromDomain = computed(
  () => sitesStore.sites.find((s) => s.id === form.site_id)?.domain ?? 'example.com',
)

/** Plain-English restatement of the schedule, under the delay input. */
const scheduleSentence = computed(() => {
  const days = form.delay_days === 1 ? '1 day' : `${form.delay_days} days`
  const who =
    form.recipient_scope === 'all_sites'
      ? 'anyone in the network'
      : 'anyone on the selected sites'
  const backlog = form.include_existing
    ? 'Everyone already past that point receives it too, as soon as the campaign is switched on.'
    : 'People who were already past that point when you switch it on are skipped.'
  return `${days} after ${who} verifies their address, they receive this once. ${backlog}`
})

onMounted(async () => {
  try {
    const [, bonusList] = await Promise.all([
      sitesStore.fetchSites(),
      api.listBonusTemplateBonuses(),
    ])
    bonuses.value = bonusList

    if (templateId.value !== null) {
      await load(templateId.value)
    } else {
      // A sensible default brand so the preview has something to render.
      form.site_id = sitesStore.sites[0]?.id ?? null
      await prefillSender()
    }

    await refreshPreview()
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to load the campaign.', life: 5000 })
  } finally {
    loading.value = false
  }
})

async function load(id: number): Promise<void> {
  const t = await api.getBonusTemplate(id)
  stored.value = t
  Object.assign(form, {
    name: t.name,
    site_id: t.site_id,
    bonus_id: t.bonus_id,
    subject: t.subject,
    preheader: t.preheader ?? '',
    from_name: t.from_name,
    from_email: t.from_email,
    body: t.body ?? '',
    audience: t.audience,
    recipient_scope: t.recipient_scope,
    // Fresh array: the form must never share a reference with the loaded
    // resource, or re-selecting a site would not trip the preview watcher.
    recipient_site_ids: [...(t.recipient_site_ids ?? [])],
    delay_days: t.delay_days,
    include_existing: t.include_existing,
  })
}

/**
 * Pre-fill the sender from the brand's Promotion Emails row.
 *
 * Pre-filled, not slaved: the campaign stores its own copy, so editing the
 * site's promotion template later does not silently change what this campaign
 * sends from. Only ever fills BLANK fields, so it cannot overwrite typing.
 */
async function prefillSender(): Promise<void> {
  if (form.site_id === null) return
  try {
    const d = await api.getBonusTemplateSenderDefaults(form.site_id)
    if (form.from_name.trim() === '') form.from_name = d.from_name
    if (form.from_email.trim() === '') form.from_email = d.from_email
  } catch {
    // Not worth a toast: the operator can type both fields, and the preview
    // renders without them.
  }
}

// Changing the brand on a NEW campaign re-offers that brand's sender. On a
// saved one it does not: those fields have been deliberately set.
watch(
  () => form.site_id,
  async () => {
    if (isNew.value) await prefillSender()
  },
)

function toPayload(): UpsertBonusTemplatePayload {
  const payload: UpsertBonusTemplatePayload = {
    name: form.name.trim(),
    site_id: form.site_id ?? undefined,
    bonus_id: form.bonus_id,
    subject: form.subject.trim(),
    preheader: form.preheader.trim() === '' ? null : form.preheader.trim(),
    from_name: form.from_name.trim(),
    from_email: form.from_email.trim(),
    body: form.body.trim() === '' ? null : form.body,
    audience: form.audience,
    recipient_scope: form.recipient_scope,
    delay_days: form.delay_days,
    include_existing: form.include_existing,
  }

  // Only under `selected_sites`. Sending it alongside `all_sites` would be
  // harmless on the server (it clears the pivot anyway) but reads as though the
  // selection still means something.
  if (form.recipient_scope === 'selected_sites') {
    payload.recipient_site_ids = [...form.recipient_site_ids]
  }

  return payload
}

// ── Debounced live preview ──────────────────────────────────────────────────
let previewTimer: ReturnType<typeof setTimeout> | undefined

async function refreshPreview(): Promise<void> {
  if (form.site_id === null) {
    previewError.value = 'Choose a brand to see the preview.'
    previewHtml.value = ''
    return
  }

  previewLoading.value = true
  try {
    const res = await api.previewBonusTemplate(
      {
        site_id: form.site_id,
        bonus_id: form.bonus_id,
        subject: form.subject,
        preheader: form.preheader,
        from_name: form.from_name,
        from_email: form.from_email,
        body: form.body,
      },
      templateId.value,
    )
    previewHtml.value = res.html
    previewError.value = ''
  } catch (e: unknown) {
    previewError.value =
      axios.isAxiosError(e) && e.response?.status === 422
        ? ((e.response.data as ErrorResponse).message ?? 'Preview could not be generated.')
        : 'Preview could not be generated.'
  } finally {
    previewLoading.value = false
  }
}

watch(
  form,
  () => {
    if (loading.value) return
    clearTimeout(previewTimer)
    previewTimer = setTimeout(refreshPreview, 500)
  },
  { deep: true },
)

// ── Save ────────────────────────────────────────────────────────────────────
async function save(): Promise<void> {
  fieldErrors.value = {}
  saving.value = true
  try {
    if (templateId.value === null) {
      const created = await api.createBonusTemplate(toPayload())
      templateId.value = created.id
      stored.value = created
      toast.add({
        severity: 'success',
        summary: 'Created',
        // Said out loud, because "saved" could otherwise be read as "sending".
        detail: 'Saved as paused. Press Activate when you want it to start sending.',
        life: 5000,
      })
      // Replace rather than push: Back should not land on a create form that
      // would make a second campaign.
      await router.replace({ name: 'bonus-template-edit', params: { id: created.id } })
    } else {
      stored.value = await api.updateBonusTemplate(templateId.value, toPayload())
      toast.add({ severity: 'success', summary: 'Saved', detail: 'Campaign updated.', life: 3000 })
    }
    await refreshPreview()
  } catch (e: unknown) {
    if (axios.isAxiosError(e) && e.response?.status === 422) {
      const data = e.response.data as ErrorResponse
      if (data.errors) {
        for (const [field, messages] of Object.entries(data.errors)) {
          fieldErrors.value[field] = messages[0] ?? ''
        }
      }
      toast.add({ severity: 'warn', summary: 'Check the form', detail: data.message, life: 5000 })
    } else {
      toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to save the campaign.', life: 5000 })
    }
  } finally {
    saving.value = false
  }
}

// ── Activate / pause ────────────────────────────────────────────────────────
const stateBusy = ref(false)

async function activate(): Promise<void> {
  if (templateId.value === null) return
  stateBusy.value = true
  try {
    stored.value = await api.activateBonusTemplate(templateId.value)
    toast.add({
      severity: 'success',
      summary: 'Running',
      detail: 'Recipients who become due from now on will receive this.',
      life: 4000,
    })
  } catch (e: unknown) {
    if (axios.isAxiosError(e) && e.response?.status === 422) {
      const data = e.response.data as { blockers?: string[]; message?: string }
      blockers.value = data.blockers ?? [data.message ?? 'This campaign is not ready to send yet.']
    } else {
      toast.add({ severity: 'error', summary: 'Error', detail: 'Could not activate the campaign.', life: 4000 })
    }
  } finally {
    stateBusy.value = false
  }
}

async function pause(): Promise<void> {
  if (templateId.value === null) return
  stateBusy.value = true
  try {
    stored.value = await api.pauseBonusTemplate(templateId.value)
    toast.add({
      severity: 'success',
      summary: 'Paused',
      detail: 'Stopped, including anything already queued.',
      life: 4000,
    })
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not pause the campaign.', life: 4000 })
  } finally {
    stateBusy.value = false
  }
}

// ── Refresh from bonus ──────────────────────────────────────────────────────
const showRefresh = ref(false)
const refreshing = ref(false)

async function refreshFromBonus(): Promise<void> {
  if (templateId.value === null) return
  refreshing.value = true
  try {
    stored.value = await api.refreshBonusTemplateBonus(templateId.value)
    showRefresh.value = false
    toast.add({
      severity: 'success',
      summary: 'Refreshed',
      detail: 'The frozen copy now matches the offer. Anyone already sent to is unaffected.',
      life: 4500,
    })
    await refreshPreview()
  } catch (e: unknown) {
    const msg = axios.isAxiosError(e)
      ? ((e.response?.data as { message?: string } | undefined)?.message ?? 'Could not refresh.')
      : 'Could not refresh.'
    toast.add({ severity: 'error', summary: 'Error', detail: msg, life: 5000 })
  } finally {
    refreshing.value = false
  }
}

/*
 * ── Send test ───────────────────────────────────────────────────────────────
 *
 * Available on the CREATE screen too, which is why there are two calls here.
 * The difference is not cosmetic:
 *
 *  - A saved campaign is tested AS SAVED, from its frozen snapshot, because
 *    that is what it will really send. Unsaved edits on screen are therefore
 *    NOT in the test, and the dialog says so rather than letting the operator
 *    conclude the editor is broken.
 *  - A draft has nothing saved and no frozen copy, so the whole form is posted
 *    and the bonus is read fresh — the same rule the preview pane follows.
 *
 * Neither writes a row to the send history. See the dialog for why.
 */
async function sendTest(): Promise<void> {
  if (testEmail.value.trim() === '' || form.site_id === null) return
  testSending.value = true
  try {
    const res =
      templateId.value === null
        ? await api.sendTestBonusTemplateDraft({
            to: testEmail.value.trim(),
            name: testName.value.trim() || undefined,
            site_id: form.site_id,
            bonus_id: form.bonus_id,
            subject: form.subject,
            preheader: form.preheader,
            from_name: form.from_name,
            from_email: form.from_email,
            body: form.body,
          })
        : await api.sendTestBonusTemplate(
            templateId.value,
            testEmail.value.trim(),
            testName.value.trim() || undefined,
          )
    toast.add({ severity: 'success', summary: 'Sent', detail: res.message, life: 6000 })
    showTest.value = false
    testEmail.value = ''
    testName.value = ''
  } catch (e: unknown) {
    const msg = axios.isAxiosError(e)
      ? ((e.response?.data as { message?: string } | undefined)?.message ?? 'Failed to send test.')
      : 'Failed to send test.'
    toast.add({ severity: 'error', summary: 'Send failed', detail: msg, life: 8000 })
  } finally {
    testSending.value = false
  }
}

function err(field: string): string | undefined {
  return fieldErrors.value[field]
}
</script>

<template>
  <div class="space-y-4">
    <!-- Header -->
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="flex items-start gap-3">
        <Button icon="pi pi-arrow-left" text severity="secondary" @click="router.push({ name: 'bonus-templates' })" />
        <div>
          <h2 class="text-lg font-semibold text-gray-900">
            {{ isNew ? 'New bonus campaign' : form.name || 'Bonus campaign' }}
          </h2>
          <p class="text-sm text-gray-500">
            <span v-if="isNew">Saved paused — nothing is sent until you activate it.</span>
            <span v-else class="inline-flex items-center gap-2">
              <Tag
                :value="stored?.is_active ? 'Running' : 'Paused'"
                :severity="stored?.is_active ? 'success' : 'secondary'"
              />
              <span v-if="stored?.is_active">sending to new recipients as they become due</span>
            </span>
          </p>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Button
          v-if="!isNew"
          label="Send history"
          icon="pi pi-history"
          severity="secondary"
          text
          @click="router.push({ name: 'bonus-template-history', query: { template: templateId } })"
        />
        <!-- Shown while creating too: a message is worth seeing in a real
             inbox BEFORE it becomes a campaign in the list. Needs a brand,
             which is what supplies the From address and the palette. -->
        <Button
          label="Send test"
          icon="pi pi-send"
          severity="secondary"
          outlined
          :disabled="form.site_id === null"
          @click="showTest = true"
        />
        <Button
          v-if="!isNew && !stored?.is_active"
          label="Activate"
          icon="pi pi-play"
          severity="success"
          :loading="stateBusy"
          @click="activate"
        />
        <Button
          v-if="!isNew && stored?.is_active"
          label="Pause"
          icon="pi pi-pause"
          severity="warn"
          outlined
          :loading="stateBusy"
          @click="pause"
        />
        <Button :label="isNew ? 'Create campaign' : 'Save changes'" icon="pi pi-check" :loading="saving" @click="save" />
      </div>
    </div>

    <div v-if="loading" class="py-20 text-center text-sm text-gray-400">Loading campaign…</div>

    <div v-else class="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <!-- ── Form ── -->
      <div class="space-y-5">
        <!-- Basics -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="mb-3 text-sm font-semibold text-gray-800">Campaign</h3>
          <div class="space-y-3">
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-600">Name</label>
              <InputText v-model="form.name" fluid placeholder="Internal name — never shown to recipients" />
              <p v-if="err('name')" class="mt-1 text-xs text-red-600">{{ err('name') }}</p>
            </div>
          </div>
        </section>

        <!-- Brand. Panel 1 of the two the header note warns about. -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="text-sm font-semibold text-gray-800">Brand</h3>
          <p class="mb-3 text-xs text-gray-500">
            Whose name is on the message — the sender, the colours, the links and the footer. This
            is <strong>not</strong> who receives it.
          </p>
          <div class="space-y-3">
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-600">Branding site</label>
              <Select
                v-model="form.site_id"
                :options="siteOptions"
                option-label="label"
                option-value="value"
                fluid
                placeholder="Choose a site"
              />
              <p v-if="err('site_id')" class="mt-1 text-xs text-red-600">{{ err('site_id') }}</p>
              <p v-else class="mt-1 text-xs text-gray-400">
                Colours, hero image and footer are read from {{ brandName }}'s Promotion Email
                template.
              </p>
            </div>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label class="mb-1 block text-xs font-medium text-gray-600">From name</label>
                <InputText v-model="form.from_name" fluid />
                <p v-if="err('from_name')" class="mt-1 text-xs text-red-600">{{ err('from_name') }}</p>
              </div>
              <div>
                <label class="mb-1 block text-xs font-medium text-gray-600">From email</label>
                <InputText v-model="form.from_email" fluid :placeholder="`offers@${fromDomain}`" />
                <p v-if="err('from_email')" class="mt-1 text-xs text-red-600">{{ err('from_email') }}</p>
                <p v-else class="mt-1 text-xs text-gray-400">
                  Pre-filled from this site's Promotion Email, then stored here — editing that
                  template later will not change this campaign.
                </p>
              </div>
            </div>
          </div>
        </section>

        <!-- Audience. Panel 2. -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="text-sm font-semibold text-gray-800">Who receives it</h3>
          <p class="mb-3 text-xs text-gray-500">
            Independent of the brand above. By default this campaign reaches every site's list —
            so {{ brandName }}'s message goes to people who signed up elsewhere.
          </p>
          <div class="space-y-3">
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-600">Lists</label>
              <Select
                v-model="form.audience"
                :options="audienceOptions"
                option-label="label"
                option-value="value"
                fluid
              />
              <p class="mt-1 text-xs text-gray-400">
                {{ audienceOptions.find((o) => o.value === form.audience)?.hint }}
              </p>
              <p v-if="err('audience')" class="mt-1 text-xs text-red-600">{{ err('audience') }}</p>
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-600">Sites</label>
              <Select
                v-model="form.recipient_scope"
                :options="scopeOptions"
                option-label="label"
                option-value="value"
                fluid
              />
              <p v-if="err('recipient_scope')" class="mt-1 text-xs text-red-600">
                {{ err('recipient_scope') }}
              </p>
              <p v-else-if="form.recipient_scope === 'all_sites'" class="mt-1 text-xs text-gray-400">
                Includes sites registered after this campaign was written.
              </p>
            </div>
            <div v-if="form.recipient_scope === 'selected_sites'">
              <label class="mb-1 block text-xs font-medium text-gray-600">Chosen sites</label>
              <MultiSelect
                v-model="form.recipient_site_ids"
                :options="siteOptions"
                option-label="label"
                option-value="value"
                fluid
                display="chip"
                filter
                placeholder="Pick the sites whose lists this reaches"
              />
              <p v-if="err('recipient_site_ids')" class="mt-1 text-xs text-red-600">
                {{ err('recipient_site_ids') }}
              </p>
              <!-- Easy to miss: the branding site is not automatically included. -->
              <p
                v-else-if="form.site_id !== null && !form.recipient_site_ids.includes(form.site_id)"
                class="mt-1 text-xs text-amber-700"
              >
                {{ brandName }} is the brand but is not in this list, so its own subscribers will
                not receive this. Add it if that is not what you meant.
              </p>
            </div>
            <!-- The one thing on this screen that reaches real people and
                 cannot be undone, stated where it is decided. -->
            <Message severity="warn" :closable="false" class="text-xs">
              Anyone who has unsubscribed on <strong>any</strong> site is skipped, and each address
              receives this campaign <strong>once ever</strong> — even if they are on several lists.
            </Message>
          </div>
        </section>

        <!-- Timing -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="mb-3 text-sm font-semibold text-gray-800">Timing</h3>
          <div class="space-y-3">
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-600">Delay after verification</label>
              <div class="flex items-center gap-2">
                <InputNumber v-model="form.delay_days" :min="1" :max="365" :step="1" show-buttons class="w-36" />
                <span class="text-sm text-gray-600">day{{ form.delay_days === 1 ? '' : 's' }}</span>
              </div>
              <p v-if="err('delay_days')" class="mt-1 text-xs text-red-600">{{ err('delay_days') }}</p>
              <p v-else class="mt-1 text-xs text-gray-500">{{ scheduleSentence }}</p>
            </div>
            <div class="flex items-start justify-between gap-4 rounded-lg bg-gray-50 px-3 py-2">
              <div>
                <p class="text-sm font-medium text-gray-800">Include the existing backlog</p>
                <p class="text-xs text-gray-500">
                  Off: the campaign starts from the moment you activate it. On: everyone already
                  past the delay is mailed too, which on a large list means a lot of email at once.
                </p>
              </div>
              <ToggleSwitch v-model="form.include_existing" />
            </div>
          </div>
        </section>

        <!-- Bonus -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <div class="mb-1 flex items-center justify-between gap-3">
            <h3 class="text-sm font-semibold text-gray-800">Bonus</h3>
            <Button
              v-if="!isNew && stored?.bonus_id"
              label="Refresh from bonus"
              icon="pi pi-refresh"
              size="small"
              text
              @click="showRefresh = true"
            />
          </div>
          <p class="mb-3 text-xs text-gray-500">
            Special offers are deliberately not listed — this builder is for the other bonus types.
          </p>
          <div class="space-y-3">
            <div>
              <Select
                v-model="form.bonus_id"
                :options="bonusOptions"
                option-label="label"
                option-value="value"
                fluid
                filter
                placeholder="Choose a bonus"
              />
              <p v-if="err('bonus_id')" class="mt-1 text-xs text-red-600">{{ err('bonus_id') }}</p>
            </div>

            <Message v-if="stored?.bonus_is_stale" severity="warn" :closable="false" class="text-xs">
              The offer has been edited since this campaign froze it. Recipients still receive the
              frozen wording below — press <strong>Refresh from bonus</strong> to take the new
              values for everyone not yet sent to.
            </Message>

            <!-- What each placeholder will actually resolve to. A dropdown of
                 titles alone makes this a guess. -->
            <div v-if="form.bonus_id !== null" class="overflow-hidden rounded-lg border border-gray-200">
              <table class="w-full text-xs">
                <tbody>
                  <tr v-for="row in snapshotRows" :key="row.placeholder" class="border-b border-gray-100 last:border-0">
                    <td class="w-28 bg-gray-50 px-2 py-1.5 font-medium text-gray-600">{{ row.label }}</td>
                    <td class="px-2 py-1.5 font-mono text-gray-400">{{ row.placeholder }}</td>
                    <td class="px-2 py-1.5 text-gray-800">
                      <span v-if="row.value.trim() !== ''">{{ row.value }}</span>
                      <span v-else class="text-gray-400">empty</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p v-if="form.bonus_id !== null && emptySnapshotFields.length > 0" class="text-xs text-gray-500">
              Empty fields render as nothing at all — no placeholder text and no “N/A”. Avoid
              using {{ emptySnapshotFields.join(', ') }} in the copy, or fill them in on the offer.
            </p>
          </div>
        </section>

        <!-- Message -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="mb-3 text-sm font-semibold text-gray-800">Message</h3>
          <div class="space-y-3">
            <p class="rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-700">
              Placeholders: <code class="font-mono">{{ GENERAL_PLACEHOLDERS }}</code
              >. Bonus fields: <code class="font-mono">{{ BONUS_PLACEHOLDERS }}</code
              >. The body also supports <code class="font-mono">**bold**</code>.
            </p>
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-600">Subject</label>
              <InputText v-model="form.subject" fluid />
              <p v-if="err('subject')" class="mt-1 text-xs text-red-600">{{ err('subject') }}</p>
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-600">Preview (preheader) text</label>
              <InputText v-model="form.preheader" fluid />
              <p class="mt-1 text-xs text-gray-400">Hidden snippet shown next to the subject in the inbox.</p>
              <p v-if="err('preheader')" class="mt-1 text-xs text-red-600">{{ err('preheader') }}</p>
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-600">Body</label>
              <Textarea v-model="form.body" rows="10" auto-resize fluid />
              <p v-if="err('body')" class="mt-1 text-xs text-red-600">{{ err('body') }}</p>
              <p v-else class="mt-1 text-xs text-gray-400">
                HTML is escaped, so paste plain text. Line breaks are kept.
              </p>
            </div>
          </div>
        </section>
      </div>

      <!-- ── Live preview ── -->
      <div class="lg:sticky lg:top-4 lg:self-start">
        <div class="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          <div class="flex items-center justify-between border-b border-gray-100 px-4 py-2.5">
            <span class="text-sm font-semibold text-gray-800">Live preview</span>
            <span v-if="previewLoading" class="text-xs text-gray-400">Updating…</span>
          </div>
          <div v-if="previewError" class="border-b border-red-100 bg-red-50 px-4 py-2 text-xs text-red-700">
            {{ previewError }}
          </div>
          <!-- Rendered by the same service the scheduler sends through, so this
               is the message rather than an impression of it. -->
          <iframe :srcdoc="previewHtml" title="Bonus email preview" class="h-[720px] w-full bg-gray-100" />
        </div>
      </div>
    </div>

    <!-- Refuse-to-activate reasons -->
    <Dialog
      :visible="blockers.length > 0"
      modal
      header="Not ready to send yet"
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

    <!-- Refresh from bonus -->
    <Dialog v-model:visible="showRefresh" modal header="Take the offer's current values?" :style="{ width: '460px' }">
      <div class="space-y-3 text-sm text-gray-700">
        <p>
          This campaign holds a frozen copy of the bonus, taken when it was built. Refreshing
          replaces that copy with whatever the offer says now.
        </p>
        <Message severity="info" :closable="false">
          Everyone <strong>not yet sent to</strong> will receive the new values. Messages already
          delivered are unaffected — this cannot change what is in someone's inbox.
        </Message>
      </div>
      <template #footer>
        <Button label="Cancel" text @click="showRefresh = false" />
        <Button label="Refresh" icon="pi pi-refresh" :loading="refreshing" @click="refreshFromBonus" />
      </template>
    </Dialog>

    <!-- Send test -->
    <Dialog v-model:visible="showTest" modal header="Send test email" :style="{ width: '460px' }">
      <div class="space-y-3">
        <p class="text-sm text-gray-600">
          Sends through the same SendGrid key the real send uses, so a success here proves that
          path.
        </p>
        <!-- Which version gets sent. The saved-vs-draft distinction is the one
             thing an operator can misread here, in both directions. -->
        <p v-if="isNew" class="text-sm text-gray-600">
          The campaign is not saved yet, so this sends <strong>exactly what is on screen</strong>.
          Nothing is created and nothing appears in the campaign list.
        </p>
        <p v-else class="text-sm text-gray-600">
          This sends the <strong>saved</strong> campaign, from its frozen bonus — unsaved edits on
          this screen are not included. Save first to test them.
        </p>
        <!-- The reason there is no history row, where someone would otherwise
             go looking for one. -->
        <Message severity="info" :closable="false" class="text-xs">
          Tests are not recorded in the send history. That is deliberate: a history row is what
          reserves an address, so recording a test to your own mailbox would stop you ever
          receiving the real one.
        </Message>
        <InputText v-model="testName" fluid placeholder="Recipient name (optional)" @keyup.enter="sendTest" />
        <InputText v-model="testEmail" fluid placeholder="you@example.com" @keyup.enter="sendTest" />
      </div>
      <template #footer>
        <Button label="Cancel" text @click="showTest = false" />
        <Button label="Send" icon="pi pi-send" :loading="testSending" @click="sendTest" />
      </template>
    </Dialog>
  </div>
</template>
