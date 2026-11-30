<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import InputText from 'primevue/inputtext'
import InputNumber from 'primevue/inputnumber'
import Textarea from 'primevue/textarea'
import ToggleSwitch from 'primevue/toggleswitch'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import { useToast } from 'primevue/usetoast'
import RemovableLabel from '@/components/forms/RemovableLabel.vue'
import axios from 'axios'
import * as api from '@/api/siteEmailTemplates'
import * as sitesApi from '@/api/sites'
import type { SiteEmailTemplate, UpdateSiteEmailTemplatePayload } from '@shared/types/siteEmailTemplate'
import type { ErrorResponse } from '@shared/types/api'

const route = useRoute()
const router = useRouter()
const toast = useToast()

const siteId = Number(route.params.siteId)

const siteName = ref('')
const fromDomain = ref('example.com')
const loading = ref(true)
const saving = ref(false)
const fieldErrors = ref<Record<string, string>>({})

// Live-preview state
const previewHtml = ref('')
const previewLoading = ref(false)
const previewError = ref('')

// Send-test dialog
const showTest = ref(false)
const testEmail = ref('')
const testName = ref('')
const testSending = ref(false)

function emptyForm(): UpdateSiteEmailTemplatePayload {
  return {
    from_name: '',
    from_email: '',
    subject: '',
    header_title: '',
    header_subtitle: '',
    heading: '',
    intro_text: '',
    offer_text: '',
    spam_notice: '',
    button_text: '',
    button_url: '',
    button_color: '',
    button_font_size: null,
    footer_note: '',
    unsubscribe_label: '',
    copyright_text: '',
    accent_color: '#4f1d96',
    active: true,
  }
}

const form = reactive<UpdateSiteEmailTemplatePayload>(emptyForm())

/*
 * The native <input type="color"> has no empty state — it shows #000000 when
 * given one, which would tell an operator the button is black when in fact no
 * colour is set and it will fall back to the accent. So the swatch is fed the
 * accent while the field is empty, and only writes to the form when actually
 * used.
 */
const buttonColorValue = computed<string>(() => form.button_color || form.accent_color || '#4f1d96')

/** Clears every button field at once — half a button renders nothing anyway. */
function clearButton(): void {
  form.button_text = ''
  form.button_url = ''
  form.button_color = ''
  form.button_font_size = null
}

const placeholders = '{{site_name}}, {{site_url}}, {{email}}, {{year}}, {{unsubscribe_url}}'

const fromEmailHint = computed(
  () => `For best deliverability, use an address on your sending domain — e.g. offers@${fromDomain.value}`,
)

onMounted(async () => {
  try {
    const [tplRes, siteRes] = await Promise.all([
      api.getEmailTemplate(siteId),
      sitesApi.getSite(siteId),
    ])
    Object.assign(form, toPayload(tplRes.data))
    fromDomain.value = tplRes.data.from_domain
    siteName.value = siteRes.data.name
    await refreshPreview()
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to load template.', life: 5000 })
  } finally {
    loading.value = false
  }
})

// Pick only the editable fields off the server resource.
function toPayload(t: SiteEmailTemplate): UpdateSiteEmailTemplatePayload {
  return {
    from_name: t.from_name,
    from_email: t.from_email,
    subject: t.subject,
    header_title: t.header_title ?? '',
    header_subtitle: t.header_subtitle ?? '',
    heading: t.heading ?? '',
    intro_text: t.intro_text ?? '',
    offer_text: t.offer_text ?? '',
    spam_notice: t.spam_notice ?? '',
    button_text: t.button_text ?? '',
    button_url: t.button_url ?? '',
    button_color: t.button_color ?? '',
    button_font_size: t.button_font_size,
    footer_note: t.footer_note ?? '',
    unsubscribe_label: t.unsubscribe_label,
    copyright_text: t.copyright_text ?? '',
    accent_color: t.accent_color,
    active: t.active,
  }
}

// ── Debounced live preview ──────────────────────────────────────────────────
let previewTimer: ReturnType<typeof setTimeout> | undefined

async function refreshPreview(): Promise<void> {
  previewLoading.value = true
  try {
    const res = await api.previewEmailTemplate(siteId, { ...form })
    previewHtml.value = res.html
    previewError.value = ''
  } catch (e: unknown) {
    // Surface the reason (e.g. from_email not on the verified domain) instead of
    // silently leaving the pane blank.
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
    await api.updateEmailTemplate(siteId, { ...form })
    toast.add({ severity: 'success', summary: 'Saved', detail: 'Email template updated.', life: 3000 })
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
      toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to save template.', life: 5000 })
    }
  } finally {
    saving.value = false
  }
}

// ── Send test ───────────────────────────────────────────────────────────────
async function sendTest(): Promise<void> {
  if (!testEmail.value.trim()) return
  testSending.value = true
  try {
    const res = await api.sendTestEmail(siteId, testEmail.value.trim(), testName.value.trim() || undefined)
    toast.add({ severity: 'success', summary: 'Sent', detail: res.message, life: 4000 })
    showTest.value = false
    testEmail.value = ''
    testName.value = ''
  } catch (e: unknown) {
    const msg =
      axios.isAxiosError(e)
        ? ((e.response?.data as { message?: string } | undefined)?.message ?? 'Failed to send test.')
        : 'Failed to send test.'
    toast.add({ severity: 'error', summary: 'Send failed', detail: msg, life: 7000 })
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
    <div class="flex items-center justify-between">
      <div class="flex items-center gap-3">
        <Button icon="pi pi-arrow-left" text severity="secondary" @click="router.push('/email-templates')" />
        <div>
          <h2 class="text-lg font-semibold text-gray-900">Subscription Email</h2>
          <p class="text-sm text-gray-500">
            Template for <span class="font-medium">{{ siteName || '…' }}</span>
          </p>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <Button label="Send test" icon="pi pi-send" severity="secondary" outlined @click="showTest = true" />
        <Button label="Save Changes" icon="pi pi-check" :loading="saving" @click="save" />
      </div>
    </div>

    <div v-if="loading" class="py-20 text-center text-sm text-gray-400">Loading template…</div>

    <div v-else class="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <!-- ── Form ── -->
      <div class="space-y-5">
        <p class="rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-700">
          Placeholders you can use anywhere: <code class="font-mono">{{ placeholders }}</code>.
          Body fields also support <code class="font-mono">**bold**</code>.
        </p>

        <!-- Sender -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="mb-3 text-sm font-semibold text-gray-800">Sender</h3>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-600">From name</label>
              <InputText v-model="form.from_name" fluid />
              <p v-if="err('from_name')" class="mt-1 text-xs text-red-600">{{ err('from_name') }}</p>
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-600">From email</label>
              <InputText v-model="form.from_email" fluid :placeholder="`offers@${fromDomain}`" />
              <p class="mt-1 text-xs text-gray-400">{{ fromEmailHint }}</p>
              <p v-if="err('from_email')" class="mt-1 text-xs text-red-600">{{ err('from_email') }}</p>
            </div>
          </div>
        </section>

        <!-- Subject + header -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="mb-3 text-sm font-semibold text-gray-800">Subject &amp; header band</h3>
          <div class="space-y-3">
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-600">Subject</label>
              <InputText v-model="form.subject" fluid />
              <p v-if="err('subject')" class="mt-1 text-xs text-red-600">{{ err('subject') }}</p>
            </div>
            <div>
              <RemovableLabel label="Header title" :value="form.header_title" @clear="form.header_title = ''" />
              <InputText v-model="form.header_title" fluid />
              <p v-if="err('header_title')" class="mt-1 text-xs text-red-600">{{ err('header_title') }}</p>
            </div>
            <div>
              <RemovableLabel label="Header subtitle" :value="form.header_subtitle" @clear="form.header_subtitle = ''" />
              <InputText v-model="form.header_subtitle" fluid />
              <p v-if="err('header_subtitle')" class="mt-1 text-xs text-red-600">{{ err('header_subtitle') }}</p>
            </div>
            <div class="flex items-center gap-3">
              <label class="text-xs font-medium text-gray-600">Accent color</label>
              <input
                type="color"
                v-model="form.accent_color"
                class="h-9 w-14 cursor-pointer rounded border border-gray-300 bg-white p-0.5"
              />
              <InputText v-model="form.accent_color" class="w-32" />
              <p v-if="err('accent_color')" class="text-xs text-red-600">{{ err('accent_color') }}</p>
            </div>
          </div>
        </section>

        <!-- Body -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="mb-3 text-sm font-semibold text-gray-800">Body</h3>
          <div class="space-y-3">
            <div>
              <RemovableLabel label="Heading" :value="form.heading" @clear="form.heading = ''" />
              <InputText v-model="form.heading" fluid />
              <p v-if="err('heading')" class="mt-1 text-xs text-red-600">{{ err('heading') }}</p>
            </div>
            <div>
              <RemovableLabel label="Intro paragraph" :value="form.intro_text" @clear="form.intro_text = ''" />
              <Textarea v-model="form.intro_text" rows="2" auto-resize fluid />
              <p v-if="err('intro_text')" class="mt-1 text-xs text-red-600">{{ err('intro_text') }}</p>
            </div>
            <div>
              <RemovableLabel label="Offer paragraph" :value="form.offer_text" @clear="form.offer_text = ''" />
              <Textarea v-model="form.offer_text" rows="2" auto-resize fluid />
              <p v-if="err('offer_text')" class="mt-1 text-xs text-red-600">{{ err('offer_text') }}</p>
            </div>
            <div>
              <RemovableLabel label="Spam notice" :value="form.spam_notice" @clear="form.spam_notice = ''" />
              <Textarea v-model="form.spam_notice" rows="2" auto-resize fluid />
              <p v-if="err('spam_notice')" class="mt-1 text-xs text-red-600">{{ err('spam_notice') }}</p>
            </div>

            <!-- THE CALL-TO-ACTION BUTTON, after the body copy because that is
                 where it renders. Entirely optional: leave the label or the
                 link empty and no button is sent at all. -->
            <div class="rounded-lg border border-gray-200 bg-gray-50/60 p-3">
              <div class="mb-2 flex items-center justify-between">
                <h4 class="text-xs font-semibold tracking-wide text-gray-700 uppercase">Button</h4>
                <Button
                  v-if="form.button_text || form.button_url"
                  label="Remove"
                  icon="pi pi-times"
                  text
                  size="small"
                  @click="clearButton"
                />
              </div>
              <!-- Says the rule rather than letting an operator discover it by
                   sending themselves a test with half a button in it. -->
              <p class="mb-3 text-xs text-gray-500">
                Appears under the body text. Both the label and the link are required — fill only one and no
                button is shown.
              </p>

              <div class="grid gap-3 sm:grid-cols-2">
                <div>
                  <label class="mb-1 block text-xs font-medium text-gray-600">Button text</label>
                  <InputText v-model="form.button_text" placeholder="Claim your bonus" maxlength="60" fluid />
                  <p v-if="err('button_text')" class="mt-1 text-xs text-red-600">{{ err('button_text') }}</p>
                </div>
                <div>
                  <label class="mb-1 block text-xs font-medium text-gray-600">Link</label>
                  <InputText v-model="form.button_url" placeholder="https://example.com/offer" fluid />
                  <p v-if="err('button_url')" class="mt-1 text-xs text-red-600">{{ err('button_url') }}</p>
                </div>
                <div class="flex items-center gap-3">
                  <label class="text-xs font-medium text-gray-600">Color</label>
                  <input
                    type="color"
                    :value="buttonColorValue"
                    class="h-9 w-14 cursor-pointer rounded border border-gray-300 bg-white p-0.5"
                    @input="form.button_color = ($event.target as HTMLInputElement).value"
                  />
                  <InputText v-model="form.button_color" :placeholder="form.accent_color" class="w-28" />
                </div>
                <div class="flex items-center gap-3">
                  <label class="text-xs font-medium text-gray-600">Font size</label>
                  <InputNumber
                    v-model="form.button_font_size"
                    :min="12"
                    :max="32"
                    show-buttons
                    suffix=" px"
                    input-class="w-20"
                  />
                </div>
              </div>
              <p v-if="err('button_color')" class="mt-1 text-xs text-red-600">{{ err('button_color') }}</p>
              <p v-if="err('button_font_size')" class="mt-1 text-xs text-red-600">{{ err('button_font_size') }}</p>

              <!-- Left blank, each falls back: the colour to the template's
                   accent, the size to 16px. Saying so here stops an operator
                   filling them in just to be safe. -->
              <p class="mt-2 text-xs text-gray-500">
                Leave the colour empty to use the accent colour, and the size empty for 16px. The label colour is
                chosen automatically — black or white, whichever stays readable on your button.
              </p>
            </div>
          </div>
        </section>

        <!-- Footer -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="mb-3 text-sm font-semibold text-gray-800">Footer &amp; unsubscribe</h3>
          <div class="space-y-3">
            <div>
              <RemovableLabel label="Footer note" :value="form.footer_note" @clear="form.footer_note = ''" />
              <Textarea v-model="form.footer_note" rows="2" auto-resize fluid />
              <p v-if="err('footer_note')" class="mt-1 text-xs text-red-600">{{ err('footer_note') }}</p>
            </div>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label class="mb-1 block text-xs font-medium text-gray-600">Unsubscribe label</label>
                <InputText v-model="form.unsubscribe_label" fluid />
                <p v-if="err('unsubscribe_label')" class="mt-1 text-xs text-red-600">{{ err('unsubscribe_label') }}</p>
              </div>
              <div>
                <RemovableLabel label="Copyright line" :value="form.copyright_text" @clear="form.copyright_text = ''" />
                <InputText v-model="form.copyright_text" fluid />
                <p v-if="err('copyright_text')" class="mt-1 text-xs text-red-600">{{ err('copyright_text') }}</p>
              </div>
            </div>
          </div>
        </section>

        <!-- Active -->
        <section class="flex items-center justify-between rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <div>
            <p class="text-sm font-medium text-gray-800">Send confirmation emails</p>
            <p class="text-xs text-gray-500">When off, subscriptions are still stored but no email is sent.</p>
          </div>
          <ToggleSwitch v-model="form.active" />
        </section>
      </div>

      <!-- ── Live preview ── -->
      <div class="lg:sticky lg:top-4 lg:self-start">
        <div class="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
          <div class="flex items-center justify-between border-b border-gray-100 px-4 py-2.5">
            <span class="text-sm font-semibold text-gray-800">Live preview</span>
            <span v-if="previewLoading" class="text-xs text-gray-400">Updating…</span>
          </div>
          <div v-if="previewError" class="border-b border-red-100 bg-red-50 px-4 py-2 text-xs text-red-700">
            {{ previewError }}
          </div>
          <iframe
            :srcdoc="previewHtml"
            title="Email preview"
            class="h-[640px] w-full bg-gray-100"
          />
        </div>
      </div>
    </div>

    <!-- Send test dialog -->
    <Dialog v-model:visible="showTest" modal header="Send test email" :style="{ width: '420px' }">
      <div class="space-y-3">
        <p class="text-sm text-gray-600">
          Sends the <strong>saved</strong> template via your configured SMTP server
          (the <code>MAIL_*</code> settings in <code>.env</code>) to the address below,
          It is sent from your server's mailbox (<code>MAIL_FROM_ADDRESS</code>) with this
          template's <strong>From name</strong> — so your mail server accepts it.
          Real subscriber emails are delivered through SendGrid.
        </p>
        <InputText
          v-model="testName"
          fluid
          placeholder="Recipient name (optional) — adds “Dear name,”"
          @keyup.enter="sendTest"
        />
        <InputText
          v-model="testEmail"
          fluid
          placeholder="you@example.com"
          @keyup.enter="sendTest"
        />
      </div>
      <template #footer>
        <Button label="Cancel" text @click="showTest = false" />
        <Button label="Send" icon="pi pi-send" :loading="testSending" @click="sendTest" />
      </template>
    </Dialog>
  </div>
</template>
