<script setup lang="ts">
/**
 * Promotion After Verification — the ONE global template + its settings.
 *
 * Adapted from views/sites/PromotionEmail.vue, which edits the per-site
 * promotion. Two deliberate differences:
 *  - no site picker and no siteId anywhere: this template is global AND
 *    single-brand. Its {{site_name}} / {{site_url}} / {{site_domain}} come from
 *    config('promotions.after_verification') on the server, fixed to Winpalack,
 *    so there is nothing for a site selector to change and the preview is always
 *    exactly what every subscriber receives;
 *  - it also owns the feature settings (enabled, delay, transport), because the
 *    delay and the sending key are meaningless without the template they drive.
 */
import { ref, reactive, computed, watch, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useRouter } from 'vue-router'
import InputText from 'primevue/inputtext'
import InputNumber from 'primevue/inputnumber'
import Textarea from 'primevue/textarea'
import ToggleSwitch from 'primevue/toggleswitch'
import Select from 'primevue/select'
import Button from 'primevue/button'
import SiteOverrides from '@/components/verificationPromotion/SiteOverrides.vue'
import Dialog from 'primevue/dialog'
import Message from 'primevue/message'
import ImageUrlField from '@/components/forms/ImageUrlField.vue'
import PromotionTargetingPanel from '@/components/promotions/PromotionTargetingPanel.vue'
import { useToast } from 'primevue/usetoast'
import OptionalBlockLabel from '@/components/forms/OptionalBlockLabel.vue'
import axios from 'axios'
import * as api from '@/api/verificationPromotion'
import { listSendgridKeys } from '@/api/sendgridKeys'
import { listMailgunKeys } from '@/api/mailgunKeys'
import { useSitesStore } from '@/stores/sitesStore'
import type {
  EmailProvider,
  UpdateVerificationPromotionEmailPayload,
  VerificationPromotionEmail,
  VerificationPromotionSocialLink,
} from '@shared/types/verificationPromotionEmail'
import type { ErrorResponse } from '@shared/types/api'

const toast = useToast()
const sitesStore = useSitesStore()
const router = useRouter()

const fromDomain = ref('example.com')
const introMin = ref(12)
const introMax = ref(32)
// Button label bounds, served by the API so this input never hard-codes them.
const buttonMin = ref(12)
const buttonMax = ref(24)
const maxDelay = ref(43200)
const loading = ref(true)
const saving = ref(false)
const fieldErrors = ref<Record<string, string>>({})

const previewHtml = ref('')
const previewLoading = ref(false)
const previewError = ref('')

const showTest = ref(false)
const testEmail = ref('')
const testName = ref('')
const testSending = ref(false)

/**
 * Which site the test is FILED UNDER — not which branding it carries.
 *
 * This template is pinned to one brand on the server, so every test lands in
 * the inbox looking identical whatever is chosen here. What the choice decides
 * is the site on the row written to the After-verification history, and so
 * whether the "Site" filter on that tab can find the test afterwards.
 *
 * Before this existed the server always filed a test under the first active
 * site, so a test of a Winpalack-branded mail appeared under Idev Affiliation
 * with nothing on screen explaining it.
 *
 * Null until the sites load, which the server reads as "use the old default" —
 * so a send before the list arrives behaves exactly as it always did.
 */
const testSiteId = ref<number | null>(null)

const testSiteOptions = computed(() =>
  sitesStore.sites.map((site) => ({ label: site.name, value: site.id })),
)

const sendgridKeys = ref<{ label: string; value: number }[]>([])
const mailgunKeys = ref<{ label: string; value: number }[]>([])

const sendgridEnvAvailable = ref(false)

/** Read-only: the brand site's active Social Links the footer's Follow row shows. */
const socialLinks = ref<VerificationPromotionSocialLink[]>([])

/**
 * The public origin this email is SENT AS — the fixed brand's (winpalack.com),
 * not the subscriber's site, the same value {{site_url}} resolves to here.
 *
 * An uploaded hero image is written under it as `<brand>/media/<path>`, so the
 * artwork in the inbox comes from the sending domain rather than from the API
 * host every site shares. Served by the API so the brand stays one config key.
 */
const brandSiteUrl = ref('')

/**
 * Only providers this server can actually send with.
 *
 * A provider with nothing behind it — Mailgun with no active key, SendGrid with
 * no SENDGRID_API_KEY — is not offered at all, rather than being selectable and
 * then failing validation. SMTP is always available: it is the .env mail server
 * every install has.
 *
 * The one exception is the provider CURRENTLY SAVED. It stays listed even when
 * it has become unusable (its last key was deleted, say), because hiding it
 * would leave the dropdown blank and misrepresent what the row is set to. The
 * hint under the key selector then explains what is missing.
 */
const providerOptions = computed<{ label: string; value: EmailProvider }[]>(() => {
  const all: { label: string; value: EmailProvider; available: boolean }[] = [
    { label: 'SendGrid (.env API key)', value: 'sendgrid_env', available: sendgridEnvAvailable.value },
    { label: 'Mailgun (stored key)', value: 'mailgun', available: mailgunKeys.value.length > 0 },
    { label: 'SMTP (.env mail server)', value: 'smtp', available: true },
    // Retired for this feature; listed only if a row still carries it.
    { label: 'SendGrid (stored key — retired)', value: 'sendgrid', available: false },
  ]

  return all
    .filter((o) => o.available || o.value === form.provider)
    .map(({ label, value }) => ({ label, value }))
})

type ColorField =
  | 'background_color' | 'body_background_color' | 'header_color' | 'heading_color'
  | 'text_color' | 'secondary_text_color' | 'muted_text_color' | 'button_color'
  | 'accent_color' | 'footer_background_color' | 'footer_text_color' | 'footer_link_color'

// Mirrors VerificationPromotionEmail::COLOR_DEFAULTS on the server (the light
// "thanks for subscribing" design). The server defaults are authoritative.
const COLOR_DEFAULTS: Record<ColorField, string> = {
  background_color: '#f4f5f7',
  body_background_color: '#ffffff',
  header_color: '#059669',
  heading_color: '#111827',
  text_color: '#374151',
  secondary_text_color: '#4b5563',
  muted_text_color: '#6b7280',
  button_color: '#059669',
  accent_color: '#059669',
  footer_background_color: '#111827',
  footer_text_color: '#b8bcba',
  footer_link_color: '#d6dad8',
}

const COLOR_FIELDS = [
  { key: 'background_color', label: 'Page canvas', hint: 'Behind the email card.' },
  { key: 'body_background_color', label: 'Body card', hint: 'The white content card.' },
  { key: 'header_color', label: 'Header band', hint: 'The brand band at the top.' },
  { key: 'heading_color', label: 'Heading', hint: 'The large title.' },
  { key: 'text_color', label: 'Body text', hint: 'Greeting and intro paragraph.' },
  { key: 'secondary_text_color', label: 'Secondary text', hint: 'The second paragraph.' },
  { key: 'muted_text_color', label: 'Muted text', hint: 'Fine print and notice.' },
  { key: 'button_color', label: 'Button', hint: 'CTA fill + rating highlight.' },
  { key: 'accent_color', label: 'Accent', hint: 'Eyebrow label and links.' },
  { key: 'footer_background_color', label: 'Footer band', hint: 'The dark footer.' },
  { key: 'footer_text_color', label: 'Footer text', hint: 'Footer body copy (raised for contrast).' },
  { key: 'footer_link_color', label: 'Footer links', hint: 'Nav, Unsubscribe, contact — kept readable.' },
] as const satisfies ReadonlyArray<{ key: ColorField; label: string; hint: string }>

function emptyForm(): UpdateVerificationPromotionEmailPayload {
  return {
    from_name: '', from_email: '', subject: '', preheader: '',
    hero_image_url: '', hero_url: '', top_button_text: '', top_button_url: '',
    heading: '',
    intro_text: '', intro_text_font_size: null, intro_text_background_color: null,
    secondary_text: '', cta_button_text: '', cta_button_url: '', button_text_font_size: null,
    disclaimer_text: '',
    unsubscribe_label: '',
    // New design components
    header_brand_text: '', confirmation_text: '', eyebrow_text: '',
    hidden_blocks: [],
    highlight_text: '', offer_terms: [],
    responsible_notice_text: '', footer_tagline: '', footer_links: [],
    affiliate_disclosure_text: '',
    // Footer legal / contact lines
    reason_text: '', age_disclaimer_text: '', postal_address: '', contact_email: '',
    email_preferences_label: '', email_preferences_url: '',
    copyright_text: '',
    ...COLOR_DEFAULTS,
    active: false,
    delay_minutes: 60,
    provider: 'sendgrid_env',
    sendgrid_key_id: null,
    mailgun_key_id: null,

    /*
     * THE LIST AND ITS TARGETING.
     *
     * This section held one template until 2026-12-28; these are what a list
     * needs. The defaults match the API's own: a campaign that states no
     * targeting is the DEFAULT-country one, which is what every campaign was
     * before targeting existed — and `include_existing` is false, so switching
     * a new campaign on cannot mail the historical list.
     */
    name: '',
    include_existing: false,
    default_country: true,
    country_ids: [],
    for_free_spin_offer: false,
    all_free_spins_types: false,
    free_spins_type_id: null,
  }
}

const form = reactive<UpdateVerificationPromotionEmailPayload>(emptyForm())

// What an editor may type. The three site tokens are GONE from this list: they
// no longer resolve per-site — the server pins them to Winpalack — so offering
// them here would advertise a choice that does not exist. They still substitute
// if typed, which is why existing saved copy keeps rendering.
// {{bonus_amount}} = the ticket bonus, {{offer_brand}} = the brand, both derived
// from this template's own fields so the CTA can stay specific.
const placeholders = '{{email}}, {{year}}, {{unsubscribe_url}}, {{bonus_amount}}, {{offer_brand}}'

// Literal placeholder tokens shown as documentation in the template. They live
// here rather than inline because Vue's tokenizer would end an interpolation at
// the first `}}` inside the string literal.
const YEAR_TOKEN = '{{year}}'
// Still substituted server-side, now from the fixed config values rather than
// the subscriber's site — so they stay valid to type, they just no longer offer
// a per-site choice.
const BRAND_TOKEN = '{{site_name}}'
const CONTACT_TOKEN = '{{contact_email}}'
const BONUS_AMOUNT_TOKEN = '{{bonus_amount}}'
const OFFER_BRAND_TOKEN = '{{offer_brand}}'

const fromEmailHint = computed(
  () => `For best deliverability, use an address on your sending domain — e.g. offers@${fromDomain.value}`,
)

// Plain-English restatement of the rule, so nobody has to guess whether the
// clock starts at subscription or at verification. It starts at VERIFICATION.
const delayExplanation = computed(() => {
  const m = form.delay_minutes ?? 0
  if (m === 0) return 'Sent as soon as the subscriber verifies (subject to the once-a-minute check).'
  const h = Math.floor(m / 60)
  const rem = m % 60
  const pretty = h > 0 ? `${h}h${rem ? ` ${rem}m` : ''}` : `${m}m`
  return `A visitor who clicks their verify link at 10:00 is emailed at ${eligibleExample(m)} — ${pretty} after they verified. When they originally subscribed does not matter.`
})

/*
 * What this campaign would do to the people who are ALREADY past the delay,
 * said in full under the switch.
 *
 * Both halves are worth stating. The "off" line is the one that explains a
 * campaign which appears to mail nobody after being switched on — the floor is
 * the activation, so a list that verified last month is behind it. The "on"
 * line is a warning and is coloured as one: there is no staging and no
 * throttle between this switch and the queue.
 */
const backlogExplanation = computed(() =>
  form.include_existing
    ? 'Everyone whose delay has already elapsed is eligible as soon as this is switched on — '
      + 'including subscribers who verified months ago. On a list of several thousand that is '
      + 'one large send, not a trickle.'
    : 'Only people whose sending moment falls at or after the campaign is switched on. '
      + 'Subscribers who were already past the delay are never mailed by it, and switching the '
      + 'campaign off and on again moves that line forward to the new moment.',
)

function eligibleExample(minutes: number): string {
  const start = new Date(2000, 0, 1, 10, 0)
  start.setMinutes(start.getMinutes() + minutes)
  return `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`
}

// Only Mailgun still asks for a stored credential. SendGrid reads .env, and so
// does SMTP, so neither shows a second dropdown.
// ('sendgrid' — a stored SendGrid key — is retired but still handled, so a row
// saved before the change keeps showing its key rather than looking unset.)
const needsKey = computed(() => form.provider === 'mailgun' || form.provider === 'sendgrid')
const selectedKeyId = computed(() =>
  form.provider === 'mailgun' ? form.mailgun_key_id : form.provider === 'sendgrid' ? form.sendgrid_key_id : null,
)
const keyOptions = computed(() =>
  form.provider === 'mailgun' ? mailgunKeys.value : form.provider === 'sendgrid' ? sendgridKeys.value : [],
)

function setKeyId(value: number | null): void {
  if (form.provider === 'mailgun') form.mailgun_key_id = value
  else if (form.provider === 'sendgrid') form.sendgrid_key_id = value
}

onMounted(async () => {
  try {
    /*
     * A CREATE still loads a template — the default one — and keeps everything
     * but its identity. That is deliberate: a new campaign that started from a
     * blank form would mean rebuilding forty message and colour fields by hand,
     * and the whole point of several campaigns is that they differ in TARGETING
     * and are identical in everything else.
     */
    const tpl = templateId.value === null
      ? await api.getVerificationPromotion()
      : await api.getVerificationPromotionTemplate(templateId.value)

    Object.assign(form, toPayload(tpl))

    if (isNew.value) {
      // Its own name, paused, and no inherited backfill line.
      form.name = ''
      form.active = false
    }

    fromDomain.value = tpl.from_domain
    maxDelay.value = tpl.max_delay_minutes
    overlapsWith.value = tpl.overlaps_with ?? null
    introMin.value = tpl.intro_text_min_size ?? introMin.value
    introMax.value = tpl.intro_text_max_size ?? introMax.value
    buttonMin.value = tpl.button_text_min_size ?? buttonMin.value
    buttonMax.value = tpl.button_text_max_size ?? buttonMax.value
    sendgridEnvAvailable.value = tpl.sendgrid_env_available
    socialLinks.value = tpl.social_links ?? []
    brandSiteUrl.value = tpl.brand_site_url ?? ''
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to load the promotion.', life: 5000 })
  }

  /*
   * The site list for the test dialog's picker.
   *
   * Independently of the template load above, and never fatal: the picker is a
   * convenience, and the server falls back to its old default when no site is
   * sent — so a failure here leaves the button working exactly as before
   * rather than blocking a test.
   */
  try {
    await sitesStore.fetchSites()
    // Default to the site the server would have picked anyway — the first
    // ACTIVE one by id — so opening the dialog and pressing Send without
    // touching the picker files the row where it always went.
    testSiteId.value = sitesStore.sites.find((s) => s.active)?.id
      ?? sitesStore.sites[0]?.id
      ?? null
  } catch { /* picker stays empty; the server's fallback still applies */ }

  // Key lists are loaded independently: one provider's endpoint failing must not
  // blank out the other's dropdown.
  try {
    const res = await listSendgridKeys('active')
    sendgridKeys.value = res.data.map((k) => ({ label: k.name, value: k.id }))
  } catch { /* leave empty; the form shows the "no keys" hint */ }
  try {
    const res = await listMailgunKeys('active')
    mailgunKeys.value = res.data.map((k) => ({ label: k.name, value: k.id }))
  } catch { /* as above */ }

  loading.value = false
  await refreshPreview()
})

function toPayload(t: VerificationPromotionEmail): UpdateVerificationPromotionEmailPayload {
  return {
    from_name: t.from_name,
    from_email: t.from_email,
    subject: t.subject,
    preheader: t.preheader ?? '',
    hero_image_url: t.hero_image_url ?? '',
    hero_url: t.hero_url ?? '',
    top_button_text: t.top_button_text ?? '',
    top_button_url: t.top_button_url ?? '',
    heading: t.heading ?? '',
    intro_text: t.intro_text ?? '',
    // Null on both = render exactly as before: default size, no panel.
    intro_text_font_size: t.intro_text_font_size ?? null,
    intro_text_background_color: t.intro_text_background_color ?? null,
    secondary_text: t.secondary_text ?? '',
    cta_button_text: t.cta_button_text ?? '',
    cta_button_url: t.cta_button_url ?? '',
    button_text_font_size: t.button_text_font_size ?? null,
    disclaimer_text: t.disclaimer_text ?? '',
    unsubscribe_label: t.unsubscribe_label,
    // New design components
    header_brand_text: t.header_brand_text ?? '',
    confirmation_text: t.confirmation_text ?? '',
    eyebrow_text: t.eyebrow_text ?? '',
    // Fresh array: the reactive form must never share a reference with the
    // loaded resource, or restoring a block would not trip the preview watcher.
    hidden_blocks: [...(t.hidden_blocks ?? [])],
    highlight_text: t.highlight_text ?? '',
    offer_terms: (t.offer_terms ?? []).map((o) => ({ label: o.label, value: o.value })),
    responsible_notice_text: t.responsible_notice_text ?? '',
    footer_tagline: t.footer_tagline ?? '',
    footer_links: (t.footer_links ?? []).map((l) => ({ label: l.label, url: l.url })),
    affiliate_disclosure_text: t.affiliate_disclosure_text ?? '',
    reason_text: t.reason_text ?? '',
    age_disclaimer_text: t.age_disclaimer_text ?? '',
    postal_address: t.postal_address ?? '',
    contact_email: t.contact_email ?? '',
    email_preferences_label: t.email_preferences_label ?? '',
    email_preferences_url: t.email_preferences_url ?? '',
    copyright_text: t.copyright_text ?? '',
    background_color: t.background_color ?? COLOR_DEFAULTS.background_color,
    body_background_color: t.body_background_color ?? COLOR_DEFAULTS.body_background_color,
    header_color: t.header_color ?? COLOR_DEFAULTS.header_color,
    heading_color: t.heading_color ?? COLOR_DEFAULTS.heading_color,
    text_color: t.text_color ?? COLOR_DEFAULTS.text_color,
    secondary_text_color: t.secondary_text_color ?? COLOR_DEFAULTS.secondary_text_color,
    muted_text_color: t.muted_text_color ?? COLOR_DEFAULTS.muted_text_color,
    button_color: t.button_color ?? COLOR_DEFAULTS.button_color,
    accent_color: t.accent_color ?? COLOR_DEFAULTS.accent_color,
    footer_background_color: t.footer_background_color ?? COLOR_DEFAULTS.footer_background_color,
    footer_text_color: t.footer_text_color ?? COLOR_DEFAULTS.footer_text_color,
    footer_link_color: t.footer_link_color ?? COLOR_DEFAULTS.footer_link_color,
    active: t.active,
    delay_minutes: t.delay_minutes,
    provider: t.provider,
    sendgrid_key_id: t.sendgrid_key_id,
    mailgun_key_id: t.mailgun_key_id,

    // Every field in this payload is posted on save, so one left out here is
    // posted EMPTY — the same trap the offer editor documents. `country_ids`
    // comes from the loaded relation and is `[]` on a default campaign.
    name: t.name ?? '',
    include_existing: t.include_existing ?? false,
    default_country: t.default_country ?? true,
    country_ids: t.country_ids ?? [],
    for_free_spin_offer: t.for_free_spin_offer ?? false,
    all_free_spins_types: t.all_free_spins_types ?? false,
    free_spins_type_id: t.free_spins_type_id ?? null,
  }
}

function nullIfBlank(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

const REMOVABLE_FIELDS = [
  'preheader', 'hero_image_url', 'hero_url', 'top_button_text', 'top_button_url', 'heading',
  'intro_text', 'secondary_text', 'cta_button_text', 'cta_button_url', 'disclaimer_text',
  'header_brand_text', 'confirmation_text', 'eyebrow_text',
  'highlight_text', 'responsible_notice_text', 'footer_tagline',
  'affiliate_disclosure_text', 'reason_text', 'age_disclaimer_text',
  'postal_address', 'contact_email', 'email_preferences_label',
  'email_preferences_url', 'copyright_text',
] as const

// ── Offer ticket terms editor ───────────────────────────────────────────────
function addOfferTerm(): void {
  form.offer_terms.push({ label: '', value: '' })
}

function removeOfferTerm(index: number): void {
  form.offer_terms.splice(index, 1)
}

// ── Footer navigation links editor ──────────────────────────────────────────
function addFooterLink(): void {
  form.footer_links.push({ label: '', url: '' })
}

function removeFooterLink(index: number): void {
  form.footer_links.splice(index, 1)
}

function toPayloadForApi(): UpdateVerificationPromotionEmailPayload {
  const payload = { ...form }
  for (const field of REMOVABLE_FIELDS) payload[field] = nullIfBlank(payload[field])
  // Drop blank footer links / offer terms (a half-filled row would fail server
  // validation) and send fresh arrays so the reactive source is never mutated.
  payload.footer_links = form.footer_links
    .map((l) => ({ label: l.label.trim(), url: l.url.trim() }))
    .filter((l) => l.label !== '' && l.url !== '')
  payload.offer_terms = form.offer_terms
    .map((o) => ({ label: o.label.trim(), value: o.value.trim() }))
    .filter((o) => o.label !== '' && o.value !== '')
  // Only the chosen provider's credential is sent; the other is cleared so a
  // stale id cannot linger and be picked up after a later provider switch.
  payload.sendgrid_key_id = form.provider === 'sendgrid' ? form.sendgrid_key_id : null
  payload.mailgun_key_id = form.provider === 'mailgun' ? form.mailgun_key_id : null
  return payload
}

function resetColors(): void {
  Object.assign(form, COLOR_DEFAULTS)
}

// ── Debounced live preview ──────────────────────────────────────────────────
let previewTimer: ReturnType<typeof setTimeout> | undefined

async function refreshPreview(): Promise<void> {
  previewLoading.value = true
  try {
    const res = await api.previewVerificationPromotion(toPayloadForApi())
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

watch(form, () => {
  if (loading.value) return
  clearTimeout(previewTimer)
  previewTimer = setTimeout(refreshPreview, 500)
}, { deep: true })

// Re-render immediately when the preview site changes — no debounce, it is a
// deliberate single action, not typing. The deep `form` watcher above has already
async function save(): Promise<void> {
  fieldErrors.value = {}
  saving.value = true
  try {
    const payload = toPayloadForApi()

    const saved = isNew.value
      ? await api.createVerificationPromotionTemplate(payload)
      : templateId.value === null
        // No id: the legacy route, which edits the default campaign through the
        // endpoint that has always served it.
        ? await api.updateVerificationPromotion(payload)
        : await api.updateVerificationPromotionTemplate(templateId.value, payload)

    Object.assign(form, toPayload(saved))
    overlapsWith.value = saved.overlaps_with ?? null

    toast.add({
      severity: 'success',
      summary: 'Saved',
      detail: isNew.value ? `“${saved.name}” created, paused.` : 'Campaign updated.',
      life: 3000,
    })

    // A create has to leave the create route, or saving again would make a
    // second campaign rather than editing the first.
    if (isNew.value) {
      await router.replace({ name: 'promotion-after-verification-edit', params: { id: saved.id } })

      return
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
      toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to save.', life: 5000 })
    }
  } finally {
    saving.value = false
  }
}

async function sendTest(): Promise<void> {
  if (!testEmail.value.trim()) return
  testSending.value = true
  try {
    const res = await api.sendTestVerificationPromotion(
      testEmail.value.trim(),
      testName.value.trim() || undefined,
      testSiteId.value,
    )
    toast.add({ severity: 'success', summary: 'Sent', detail: res.message, life: 4000 })
    showTest.value = false
    testEmail.value = ''
    testName.value = ''
  } catch (e: unknown) {
    const msg = axios.isAxiosError(e)
      ? ((e.response?.data as { message?: string } | undefined)?.message ?? 'Failed to send test.')
      : 'Failed to send test.'
    toast.add({ severity: 'error', summary: 'Send failed', detail: msg, life: 7000 })
  } finally {
    testSending.value = false
  }
}

/*
 * THREE MODES, one component.
 *
 * This screen was a single form over a single template until 2026-12-28. It is
 * now the editor for a LIST, and it has to serve:
 *
 *   /promotion-after-verification/create   a new campaign
 *   /promotion-after-verification/:id      one campaign
 *   (no id at all)                         the DEFAULT campaign — what the
 *                                          singleton endpoints answer, and what
 *                                          any bookmark or old link still hits
 *
 * The third is why the singleton calls are kept rather than replaced: an
 * operator's bookmark must not 404, and the preview, the test sender and the
 * per-site override panels on this page all speak to endpoints that have no id.
 */
const route = useRoute()

/** The campaign being edited, or null on a create / the default-row route. */
const templateId = computed<number | null>(() => {
  const raw = route.params.id
  const id = Number(Array.isArray(raw) ? raw[0] : raw)

  return Number.isFinite(id) && id > 0 ? id : null
})

const isNew = computed(() => route.name === 'promotion-after-verification-create')

/** Another live campaign aimed at exactly the same people, by name. */
const overlapsWith = ref<string | null>(null)

function err(field: string): string | undefined {
  return fieldErrors.value[field]
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between">
      <div>
        <h2 class="text-lg font-semibold text-gray-900">Promotion After Verification</h2>
        <p class="text-sm text-gray-500">
          One template for every site — sent once, after a subscriber confirms their email.
        </p>
      </div>
      <div class="flex items-center gap-2">
        <!-- Where to see what this stream actually sent. It mails with nobody
             pressing anything, so the history is the only feedback there is. -->
        <Button
          label="History"
          icon="pi pi-history"
          severity="secondary"
          outlined
          @click="router.push({ name: 'email-history', query: { tab: 'post-verification' } })"
        />
        <Button label="Send test" icon="pi pi-send" severity="secondary" outlined @click="showTest = true" />
        <Button label="Save Changes" icon="pi pi-check" :loading="saving" @click="save" />
      </div>
    </div>

    <div v-if="loading" class="py-20 text-center text-sm text-gray-400">Loading…</div>

    <div v-else class="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <div class="space-y-5">
        <!-- ── Settings ── -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="mb-3 text-sm font-semibold text-gray-800">Settings</h3>

          <!-- THE NAME, which until now could only be set by the API, by the
               migration or by the duplicate button's "(copy)" suffix. A list
               of campaigns whose names cannot be changed is a list of rows
               called "Default", "Default (copy)" and "Default (copy) (copy)",
               and the Campaign column is the only thing telling them apart.

               It is admin-only: no reader ever sees it, which is worth saying
               on the screen so nobody writes a subject line into it. -->
          <div class="mb-4">
            <label class="mb-1 block text-xs font-medium text-gray-600">Campaign name</label>
            <InputText v-model="form.name" fluid maxlength="120" placeholder="Belgium — free spins" />
            <p class="mt-1 text-xs text-gray-500">
              For the campaign list only — never shown to a reader, and not part of the email.
              Name it after who it reaches, which is what the list is read for.
            </p>
            <p v-if="err('name')" class="mt-1 text-xs text-red-600">{{ err('name') }}</p>
          </div>

          <div class="mb-4 flex items-start justify-between gap-4 rounded-lg bg-gray-50 px-3 py-2.5">
            <div>
              <p class="text-sm font-medium text-gray-800">Enabled</p>
              <p class="text-xs text-gray-500">
                While off, nothing is sent and no subscriber is consumed. Switching it on starts
                the campaign from that moment — whether the people who became eligible in the
                meantime are caught up is the setting below.
              </p>
            </div>
            <ToggleSwitch v-model="form.active" />
          </div>
          <p v-if="err('active')" class="mb-3 text-xs text-red-600">{{ err('active') }}</p>

          <div class="mb-4">
            <label class="mb-1 block text-xs font-medium text-gray-600">
              Send promotion email this many minutes after verification
            </label>
            <InputNumber
              v-model="form.delay_minutes"
              :min="0"
              :max="maxDelay"
              :step="1"
              show-buttons
              fluid
              suffix=" min"
            />
            <p class="mt-1 text-xs text-gray-500">{{ delayExplanation }}</p>
            <!-- The claim here used to end "…so turning this on cannot mail
                 your existing list", which was only ever true of the rows with
                 no timestamp and now reads as a flat contradiction of the
                 switch below. The fact is kept; the conclusion belongs to the
                 switch, which is where it is actually decided. -->
            <p class="mt-1 text-xs text-gray-400">
              Measured from when the visitor <strong>verified</strong> (the newsletter's
              verified&nbsp;at), not from when they subscribed. Subscribers who verified before
              this feature existed have no verification timestamp at all and are never sent to,
              whatever the switch below says.
            </p>
            <p v-if="err('delay_minutes')" class="mt-1 text-xs text-red-600">{{ err('delay_minutes') }}</p>
          </div>

          <!-- THE BACKFILL LINE, where it is decided rather than only reported
               on the list. Worded identically to the bonus-template editor's
               switch: it is the same rule, and two names for it would read as
               two different settings. -->
          <div class="mb-2 flex items-start justify-between gap-4 rounded-lg bg-gray-50 px-3 py-2.5">
            <div>
              <p class="text-sm font-medium text-gray-800">Include the existing list</p>
              <p class="text-xs text-gray-500">
                Off: the campaign starts from the moment you switch it on, and anyone already
                past the delay is skipped. On: they are mailed too, which on a large list means
                a lot of email at once.
              </p>
            </div>
            <ToggleSwitch v-model="form.include_existing" />
          </div>
          <p class="mb-4 text-xs" :class="form.include_existing ? 'text-amber-700' : 'text-gray-400'">
            {{ backlogExplanation }}
          </p>

          <!-- WHO this campaign is for. The same panel the bonus-template
               editor renders, because one selector picks between the two
               sections' campaigns and they must offer the same choices in the
               same words. -->
          <div class="mb-4">
            <PromotionTargetingPanel :form="form" :errors="fieldErrors" :overlaps-with="overlapsWith" />
          </div>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-600">Send with</label>
              <Select
                v-model="form.provider"
                :options="providerOptions"
                option-label="label"
                option-value="value"
                fluid
              />
              <p v-if="err('provider')" class="mt-1 text-xs text-red-600">{{ err('provider') }}</p>
            </div>
            <div v-if="needsKey">
              <label class="mb-1 block text-xs font-medium text-gray-600">
                {{ form.provider === 'mailgun' ? 'Mailgun key' : 'SendGrid key' }}
              </label>
              <Select
                :model-value="selectedKeyId"
                :options="keyOptions"
                option-label="label"
                option-value="value"
                placeholder="Select a key"
                fluid
                @update:model-value="setKeyId"
              />
              <p v-if="keyOptions.length === 0" class="mt-1 text-xs text-amber-600">
                No active keys — add one under
                {{ form.provider === 'mailgun' ? 'Mailgun Keys' : 'SendGrid Keys' }} first.
              </p>
              <p v-if="err('sendgrid_key_id')" class="mt-1 text-xs text-red-600">{{ err('sendgrid_key_id') }}</p>
              <p v-if="err('mailgun_key_id')" class="mt-1 text-xs text-red-600">{{ err('mailgun_key_id') }}</p>
            </div>
          </div>

          <Message severity="info" :closable="false" class="mt-3 text-xs">
            <span v-if="form.provider === 'sendgrid_env'">
              Sends through <code class="font-mono">SENDGRID_API_KEY</code> from the server's
              <code class="font-mono">.env</code> — the same key the subscribe and verify emails
              use. Nothing to select here.
            </span>
            <span v-else-if="form.provider === 'smtp'">
              Sends through the SMTP mail server configured in the server's
              <code class="font-mono">.env</code>.
            </span>
            <span v-else>
              Sends with the key you pick here, managed under
              {{ form.provider === 'mailgun' ? 'Mailgun Keys' : 'SendGrid Keys' }}.
            </span>
          </Message>
        </section>

        <p class="rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-700">
          Placeholders you can use anywhere: <code class="font-mono">{{ placeholders }}</code>.
          Body fields also support <code class="font-mono">**bold**</code>.
          <span class="mt-1 block">
            This email always goes out with <strong>Winpalack</strong> branding — the name, links and
            contact address are fixed on the server — no matter which site the subscriber verified on.
          </span>
        </p>

        <!-- ── Sender ── -->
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

        <!-- ── Subject ── -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="mb-3 text-sm font-semibold text-gray-800">Subject &amp; preview</h3>
          <div class="space-y-3">
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-600">Subject</label>
              <InputText v-model="form.subject" fluid />
              <p v-if="err('subject')" class="mt-1 text-xs text-red-600">{{ err('subject') }}</p>
            </div>
            <div>
              <OptionalBlockLabel
                label="Preview (preheader) text"
                block="preheader"
                v-model:hidden="form.hidden_blocks"
              />
              <InputText v-model="form.preheader" fluid />
              <p class="mt-1 text-xs text-gray-400">Hidden snippet shown next to the subject in the inbox.</p>
            </div>
          </div>
        </section>

        <!-- ── Hero ── -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="mb-3 text-sm font-semibold text-gray-800">Hero &amp; offer link</h3>
          <div class="space-y-3">
            <div>
              <OptionalBlockLabel
                label="Banner image URL"
                block="hero_image_url"
                v-model:hidden="form.hidden_blocks"
              />
              <!-- Upload, or paste a URL. Uploading stores the file on our
                   own disk and writes the BRAND's link here — see
                   ImageUrlField. -->
              <ImageUrlField
                v-model="form.hero_image_url"
                :site-url="brandSiteUrl"
                placeholder="https://… (or upload)"
              />
              <p class="mt-1 text-xs text-gray-400">
                Recommended <strong>600×300</strong>. The banner sits below the heading, so the message still
                reads when a client blocks images.
              </p>
              <p v-if="err('hero_image_url')" class="mt-1 text-xs text-red-600">{{ err('hero_image_url') }}</p>
            </div>
            <div>
              <OptionalBlockLabel
                label="Offer link"
                block="hero_url"
                v-model:hidden="form.hidden_blocks"
              />
              <InputText v-model="form.hero_url" fluid />
              <p class="mt-1 text-xs text-gray-400">
                Where the hero image and both buttons point. Leave empty and they fall back to
                winpalack.com.
              </p>
            </div>
            <div>
              <OptionalBlockLabel
                label="Top button text"
                block="top_button_text"
                v-model:hidden="form.hidden_blocks"
              />
              <InputText v-model="form.top_button_text" fluid />
              <p class="mt-1 text-xs text-gray-400">
                Shown under the banner. Leave empty to hide the button.
              </p>
            </div>
            <div>
              <OptionalBlockLabel
                label="Top button link"
                block="top_button_url"
                v-model:hidden="form.hidden_blocks"
                remove-label="Remove link"
              />
              <InputText v-model="form.top_button_url" fluid placeholder="https://example.com/offer" />
              <p v-if="err('top_button_url')" class="mt-1 text-xs text-red-600">
                {{ err('top_button_url') }}
              </p>
              <p v-else class="mt-1 text-xs text-gray-400">
                Where the top button sends the reader. Leave empty to reuse the offer link.
              </p>
            </div>
            <div>
              <OptionalBlockLabel
                label="Header brand text"
                block="header_brand_text"
                v-model:hidden="form.hidden_blocks"
              />
              <InputText v-model="form.header_brand_text" fluid />
              <p class="mt-1 text-xs text-gray-400">
                Shown in the coloured header band and linked to the offer. Leave it as
                <code class="font-mono">{{ BRAND_TOKEN }}</code> and it reads “Winpalack” for everyone.
              </p>
            </div>
            <div>
              <OptionalBlockLabel
                label="Confirmation strip"
                block="confirmation_text"
                v-model:hidden="form.hidden_blocks"
              />
              <InputText v-model="form.confirmation_text" fluid placeholder="✓ Your email is confirmed — your offer is unlocked" />
              <p class="mt-1 text-xs text-gray-400">
                Thin coloured bar at the very top: the one confirmation line, so the heading can focus on the offer.
              </p>
            </div>
          </div>
        </section>

        <!-- ── Offer ticket ── -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="mb-1 text-sm font-semibold text-gray-800">Offer ticket</h3>
          <p class="mb-3 text-xs text-gray-400">
            The boxed callout under the banner: the bonus amount headline over the terms a subscriber checks
            before clicking. Clear everything here to hide the box.
          </p>
          <div class="space-y-3">
            <div>
              <OptionalBlockLabel
                label="Eyebrow label"
                block="eyebrow_text"
                v-model:hidden="form.hidden_blocks"
              />
              <InputText v-model="form.eyebrow_text" fluid placeholder="Exclusive subscriber offer" />
              <p class="mt-1 text-xs text-gray-400">Small uppercase line above the heading.</p>
            </div>
            <div>
              <OptionalBlockLabel
                label="Bonus amount"
                block="highlight_text"
                v-model:hidden="form.hidden_blocks"
              />
              <InputText v-model="form.highlight_text" fluid placeholder="100 Free Spins" />
              <p class="mt-1 text-xs text-gray-400">
                The big headline at the top of the ticket. Also available as
                <code class="font-mono">{{ BONUS_AMOUNT_TOKEN }}</code> in the button and other fields.
              </p>
            </div>

            <div>
              <div class="mb-1 flex items-center justify-between">
                <label class="block text-xs font-medium text-gray-600">Ticket terms (columns)</label>
                <Button label="Add term" icon="pi pi-plus" size="small" text @click="addOfferTerm" />
              </div>
              <p v-if="form.offer_terms.length === 0" class="text-xs text-gray-400">
                No terms. Add up to six, e.g. Wagering / 40x, Min deposit / None, Offer ends / 7 days.
              </p>
              <div v-for="(term, i) in form.offer_terms" :key="i" class="mb-2 flex items-center gap-2">
                <InputText v-model="term.label" class="w-2/5" placeholder="Label (e.g. Wagering)" />
                <InputText v-model="term.value" class="flex-1" placeholder="Value (e.g. 40x)" />
                <Button icon="pi pi-trash" size="small" text severity="danger" @click="removeOfferTerm(i)" />
              </div>
              <p v-if="err('offer_terms')" class="mt-1 text-xs text-red-600">{{ err('offer_terms') }}</p>
            </div>
          </div>
        </section>

        <!-- ── Body ── -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="mb-3 text-sm font-semibold text-gray-800">Body</h3>
          <div class="space-y-3">
            <div>
              <OptionalBlockLabel
                label="Heading"
                block="heading"
                v-model:hidden="form.hidden_blocks"
              />
              <InputText v-model="form.heading" fluid />
            </div>
            <div>
              <OptionalBlockLabel
                label="Intro text"
                block="intro_text"
                v-model:hidden="form.hidden_blocks"
              />
              <Textarea v-model="form.intro_text" rows="3" fluid auto-resize />

              <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label class="mb-1 block text-xs font-medium text-gray-600">Text size</label>
                  <div class="flex items-center gap-2">
                    <InputNumber
                      v-model="form.intro_text_font_size"
                      :min="introMin"
                      :max="introMax"
                      :step="1"
                      show-buttons
                      class="w-36"
                      :placeholder="String(introMin)"
                    />
                    <span class="text-sm text-gray-600">px</span>
                  </div>
                  <p v-if="err('intro_text_font_size')" class="mt-1 text-xs text-red-600">
                    {{ err('intro_text_font_size') }}
                  </p>
                  <p v-else class="mt-1 text-xs text-gray-400">
                    Leave empty for the default. Between {{ introMin }} and {{ introMax }} px.
                  </p>
                </div>

                <div>
                  <div class="mb-1 flex items-center justify-between gap-2">
                    <label class="block text-xs font-medium text-gray-600">Background panel</label>
                    <Button
                      v-if="form.intro_text_background_color"
                      label="Remove"
                      icon="pi pi-trash"
                      text
                      severity="danger"
                      size="small"
                      @click="form.intro_text_background_color = null"
                    />
                  </div>
                  <div class="flex items-center gap-2">
                    <input
                      type="color"
                      :value="form.intro_text_background_color ?? '#f3f4f6'"
                      class="h-9 w-12 cursor-pointer rounded border border-gray-300"
                      @input="form.intro_text_background_color = ($event.target as HTMLInputElement).value"
                    />
                    <InputText
                      :model-value="form.intro_text_background_color ?? ''"
                      placeholder="#f3f4f6"
                      class="w-32"
                      @update:model-value="form.intro_text_background_color = ($event || null) as string | null"
                    />
                  </div>
                  <p v-if="err('intro_text_background_color')" class="mt-1 text-xs text-red-600">
                    {{ err('intro_text_background_color') }}
                  </p>
                  <p v-else class="mt-1 text-xs text-gray-400">
                    Empty = no panel. Set a colour to sit the paragraph on a tinted block.
                  </p>
                </div>
              </div>
            </div>
            <div>
              <OptionalBlockLabel
                label="Secondary text"
                block="secondary_text"
                v-model:hidden="form.hidden_blocks"
              />
              <Textarea v-model="form.secondary_text" rows="3" fluid auto-resize />
            </div>
            <div>
              <OptionalBlockLabel
                label="CTA button text"
                block="cta_button_text"
                v-model:hidden="form.hidden_blocks"
              />
              <InputText v-model="form.cta_button_text" fluid />
              <p class="mt-1 text-xs text-gray-400">
                Keep it specific by building it from the offer:
                <code class="font-mono">Claim {{ BONUS_AMOUNT_TOKEN }} at {{ OFFER_BRAND_TOKEN }}</code>
                (bonus amount + brand).
              </p>
            </div>
            <div>
              <OptionalBlockLabel
                label="CTA button link"
                block="cta_button_url"
                v-model:hidden="form.hidden_blocks"
              />
              <InputText
                v-model="form.cta_button_url"
                fluid
                placeholder="https://example.com/offer"
              />
              <p v-if="err('cta_button_url')" class="mt-1 text-xs text-red-600">
                {{ err('cta_button_url') }}
              </p>
              <p v-else class="mt-1 text-xs text-gray-400">
                Where the button sends the reader. Leave empty to reuse the banner link, then
                winpalack.com. Tracking macros are allowed.
              </p>
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-600">Button text size</label>
              <div class="flex items-center gap-2">
                <InputNumber
                  v-model="form.button_text_font_size"
                  :min="buttonMin"
                  :max="buttonMax"
                  :step="1"
                  show-buttons
                  class="w-36"
                  :placeholder="String(buttonMin)"
                />
                <span class="text-sm text-gray-600">px</span>
              </div>
              <p v-if="err('button_text_font_size')" class="mt-1 text-xs text-red-600">
                {{ err('button_text_font_size') }}
              </p>
              <p v-else class="mt-1 text-xs text-gray-400">
                Applies to BOTH buttons — the one above the banner and the one below it. They
                share a fixed width so they read as one repeated call to action, and sizing
                them separately would undo that. Leave empty for the default. Between
                {{ buttonMin }} and {{ buttonMax }} px.
              </p>
            </div>
            <div>
              <OptionalBlockLabel
                label="Disclaimer"
                block="disclaimer_text"
                v-model:hidden="form.hidden_blocks"
              />
              <Textarea v-model="form.disclaimer_text" rows="2" fluid auto-resize />
            </div>
            <div>
              <OptionalBlockLabel
                label="Responsible gambling notice"
                block="responsible_notice_text"
                v-model:hidden="form.hidden_blocks"
              />
              <Textarea v-model="form.responsible_notice_text" rows="2" fluid auto-resize />
              <p class="mt-1 text-xs text-gray-400">Boxed notice below the body. Supports <code class="font-mono">**bold**</code>.</p>
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-600">Unsubscribe label</label>
              <InputText v-model="form.unsubscribe_label" fluid />
              <p class="mt-1 text-xs text-gray-400">Required — marketing email must carry an opt-out link.</p>
              <p v-if="err('unsubscribe_label')" class="mt-1 text-xs text-red-600">{{ err('unsubscribe_label') }}</p>
            </div>
          </div>
        </section>

        <!-- ── Footer ── -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="mb-3 text-sm font-semibold text-gray-800">Footer</h3>
          <div class="space-y-3">
            <div>
              <OptionalBlockLabel
                label="Footer tagline"
                block="footer_tagline"
                v-model:hidden="form.hidden_blocks"
              />
              <Textarea v-model="form.footer_tagline" rows="2" fluid auto-resize />
            </div>

            <div>
              <div class="mb-1 flex items-center justify-between">
                <label class="block text-xs font-medium text-gray-600">Footer navigation links</label>
                <Button label="Add link" icon="pi pi-plus" size="small" text @click="addFooterLink" />
              </div>
              <p v-if="form.footer_links.length === 0" class="text-xs text-gray-400">
                No footer links. Add one, or leave empty to hide the row. Point them at
                winpalack.com — this email is Winpalack-branded for every recipient.
              </p>
              <div v-for="(link, i) in form.footer_links" :key="i" class="mb-2 flex items-center gap-2">
                <InputText v-model="link.label" class="w-2/5" placeholder="Label" />
                <InputText v-model="link.url" class="flex-1" placeholder="https://example.com/about" />
                <Button icon="pi pi-trash" size="small" text severity="danger" @click="removeFooterLink(i)" />
              </div>
              <p v-if="err('footer_links')" class="mt-1 text-xs text-red-600">{{ err('footer_links') }}</p>
            </div>

            <div>
              <OptionalBlockLabel
                label="Social links"
                block="social_links"
                v-model:hidden="form.hidden_blocks"
              />
              <ul v-if="socialLinks.length > 0" class="flex flex-wrap gap-2">
                <li
                  v-for="link in socialLinks"
                  :key="link.url"
                  class="flex items-center gap-1.5 rounded-full border border-gray-200 py-1 pl-1 pr-3 text-xs text-gray-700"
                  :title="link.url"
                >
                  <img v-if="link.icon_url" :src="link.icon_url" alt="" width="20" height="20" class="h-5 w-5 rounded-full ring-1 ring-gray-200" />
                  {{ link.label }}
                </li>
              </ul>
              <p v-else class="text-xs text-gray-400">No active social links.</p>
              <p class="mt-1 text-xs text-gray-400">
                The brand site's active accounts, in their set order. Add, reorder or switch them off on the
                <RouterLink :to="{ name: 'social-links' }" class="text-primary underline">Social Links</RouterLink>
                page.
              </p>
            </div>

            <div>
              <OptionalBlockLabel
                label="Affiliate disclosure"
                block="affiliate_disclosure_text"
                v-model:hidden="form.hidden_blocks"
              />
              <Textarea v-model="form.affiliate_disclosure_text" rows="2" fluid auto-resize />
            </div>

            <div class="mt-1 border-t border-gray-100 pt-3">
              <p class="mb-2 text-xs font-semibold text-gray-500">Legal &amp; contact (required for deliverability)</p>
            </div>

            <div>
              <OptionalBlockLabel
                label="Reason for receipt"
                block="reason_text"
                v-model:hidden="form.hidden_blocks"
              />
              <InputText v-model="form.reason_text" fluid />
              <p class="mt-1 text-xs text-gray-400">
                Reminds the reader they opted in, so they unsubscribe instead of reporting spam.
              </p>
            </div>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <OptionalBlockLabel
                label="Email preferences label"
                block="email_preferences_label"
                v-model:hidden="form.hidden_blocks"
              />
                <InputText v-model="form.email_preferences_label" fluid placeholder="Email preferences" />
              </div>
              <div>
                <OptionalBlockLabel
                label="Email preferences URL"
                block="email_preferences_url"
                v-model:hidden="form.hidden_blocks"
              />
                <InputText v-model="form.email_preferences_url" fluid placeholder="https://example.com/email-preferences" />
              </div>
            </div>
            <p class="text-xs text-gray-400">
              Shown next to Unsubscribe, at the same weight — a "fewer emails" option so readers cut back
              instead of leaving. Both must be set for the link to appear.
            </p>

            <div>
              <OptionalBlockLabel
                label="Age disclaimer"
                block="age_disclaimer_text"
                v-model:hidden="form.hidden_blocks"
              />
              <InputText v-model="form.age_disclaimer_text" fluid placeholder="18+ only. Gambling can be addictive — play responsibly." />
            </div>

            <div>
              <OptionalBlockLabel
                label="Postal address"
                block="postal_address"
                v-model:hidden="form.hidden_blocks"
              />
              <InputText v-model="form.postal_address" fluid />
              <p class="mt-1 text-xs text-gray-400">
                The company's registered postal address — mandatory under CAN-SPAM and weighed by Gmail/Outlook.
                Shown after the site name.
              </p>
            </div>

            <div>
              <OptionalBlockLabel
                label="Contact email"
                block="contact_email"
                v-model:hidden="form.hidden_blocks"
              />
              <InputText v-model="form.contact_email" fluid placeholder="info@example.com" />
              <p class="mt-1 text-xs text-gray-400">
                A <strong>monitored</strong> mailbox that accepts replies — never no-reply@ / promo@.
                Leave it as <code class="font-mono">{{ CONTACT_TOKEN }}</code> to use the address configured
                on the server (currently info@winpalack.com), so it only ever has to change in one place.
              </p>
            </div>

            <div>
              <OptionalBlockLabel
                label="Copyright line"
                block="copyright_text"
                v-model:hidden="form.hidden_blocks"
              />
              <InputText v-model="form.copyright_text" fluid />
              <p class="mt-1 text-xs text-gray-400">
                Use <code class="font-mono">{{ YEAR_TOKEN }}</code> for the current year.
              </p>
            </div>
          </div>
        </section>

        <!-- ── Colours ── -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <div class="mb-3 flex items-center justify-between">
            <h3 class="text-sm font-semibold text-gray-800">Colours</h3>
            <Button label="Reset" size="small" text severity="secondary" @click="resetColors" />
          </div>
          <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div v-for="c in COLOR_FIELDS" :key="c.key">
              <label class="mb-1 block text-xs font-medium text-gray-600">{{ c.label }}</label>
              <div class="flex items-center gap-2">
                <input v-model="form[c.key]" type="color" class="h-8 w-10 cursor-pointer rounded border border-gray-300" />
                <InputText v-model="form[c.key]" class="flex-1 font-mono text-xs" />
              </div>
              <p class="mt-1 text-xs text-gray-400">{{ c.hint }}</p>
              <p v-if="err(c.key)" class="mt-1 text-xs text-red-600">{{ err(c.key) }}</p>
            </div>
          </div>
        </section>

        <!-- Per-site overrides. Saved on its own endpoint, not through this
             form's payload: the template above is global, and mixing the two
             would make "Save" ambiguous about what it was saving. -->
        <SiteOverrides :brand-site-url="brandSiteUrl" />
      </div>

      <!-- ── Live preview ── -->
      <div class="lg:sticky lg:top-4 lg:self-start">
        <div class="rounded-xl border border-gray-200 bg-white shadow-sm">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-2.5">
            <div class="flex items-center gap-2">
              <h3 class="text-sm font-semibold text-gray-800">Preview</h3>
              <span v-if="previewLoading" class="text-xs text-gray-400">Rendering…</span>
            </div>
          </div>
          <!-- No "preview as" picker: the branding is fixed on the server, so
               every site would render the same pixels and the control would only
               suggest a choice that no longer exists. -->
          <p class="border-b border-gray-100 px-4 py-1.5 text-xs text-gray-400">
            Always sent with <strong>Winpalack</strong> branding, whichever site the subscriber
            verified on — so this preview is exactly what every recipient gets.
          </p>
          <div class="p-3">
            <p v-if="previewError" class="rounded bg-red-50 px-3 py-2 text-xs text-red-700">{{ previewError }}</p>
            <iframe
              v-else
              :srcdoc="previewHtml"
              class="h-[70vh] w-full rounded border border-gray-200 bg-white"
              title="Promotion email preview"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- ── Send test ── -->
    <Dialog v-model:visible="showTest" modal header="Send test email" :style="{ width: '26rem' }">
      <div class="space-y-3">
        <div>
          <label class="mb-1 block text-xs font-medium text-gray-600">Send to</label>
          <InputText v-model="testEmail" fluid placeholder="you@example.com" />
        </div>
        <div>
          <label class="mb-1 block text-xs font-medium text-gray-600">Recipient name (optional)</label>
          <InputText v-model="testName" fluid />
          <p class="mt-1 text-xs text-gray-400">Drives the “Dear {name},” greeting.</p>
        </div>
        <!-- Rendered only when the list actually loaded. An empty dropdown
             would suggest the choice is broken, when in fact the server simply
             falls back to its own default. -->
        <div v-if="testSiteOptions.length > 0">
          <label class="mb-1 block text-xs font-medium text-gray-600">Record under site</label>
          <Select
            v-model="testSiteId"
            :options="testSiteOptions"
            option-label="label"
            option-value="value"
            fluid
          />
          <!-- Says what the control does AND what it does not do. The obvious
               reading of a site picker on an email dialog is that it changes
               the branding; here it cannot, and an operator who expects it to
               would file a bug against working code. -->
          <p class="mt-1 text-xs text-gray-400">
            Which site this test appears under in the After-verification history.
            It does not change the email — the branding is fixed for every site.
          </p>
        </div>
        <Message severity="info" :closable="false" class="text-xs">
          Sends the <strong>saved</strong> template through the transport configured above, so this
          also proves that key works.
          <span class="mt-1 block">
            The test goes through the same code path as the automatic send, so its branding is
            identical to what subscribers receive.
          </span>
        </Message>
      </div>
      <template #footer>
        <Button label="Cancel" text severity="secondary" @click="showTest = false" />
        <Button label="Send" icon="pi pi-send" :loading="testSending" @click="sendTest" />
      </template>
    </Dialog>
  </div>
</template>
