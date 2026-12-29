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
import ImageUrlField from '@/components/forms/ImageUrlField.vue'
import OptionalBlockLabel from '@/components/forms/OptionalBlockLabel.vue'
import type {
  BonusTemplate,
  BonusTemplateAudience,
  BonusTemplateCasinoOption,
  BonusTemplateColors,
  BonusTemplateFooterLink,
  BonusTemplateLayout,
  BonusTemplateMessage,
  BonusTemplateOfferTerm,
  BonusTemplateOptionalBlock,
  BonusTemplateRow,
  BonusTemplateScope,
  UpsertBonusTemplatePayload,
} from '@shared/types/bonusTemplate'
import PromotionTargetingPanel from '@/components/promotions/PromotionTargetingPanel.vue'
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
const casinos = ref<BonusTemplateCasinoOption[]>([])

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

/**
 * The palette, in the order the editor lists it, with the surface each colour
 * paints.
 *
 * ONE list drives the form state, the payload, the hydration and the pickers,
 * so a colour cannot be added to the type and then silently not saved.
 */
const COLOR_FIELDS: { key: keyof BonusTemplateColors; label: string; hint: string }[] = [
  { key: 'background_color', label: 'Page background', hint: 'The canvas around the message card.' },
  { key: 'body_background_color', label: 'Card background', hint: 'Behind the copy, banner and ticket.' },
  { key: 'heading_color', label: 'Heading', hint: 'The large title and the ticket values.' },
  { key: 'text_color', label: 'Body text', hint: 'The intro paragraph.' },
  { key: 'secondary_text_color', label: 'Closing text', hint: 'The paragraph under the offer.' },
  { key: 'muted_text_color', label: 'Fine print', hint: 'Disclaimer, notice and ticket labels.' },
  { key: 'button_color', label: 'Buttons', hint: 'Both buttons, the confirmation strip and the ticket amount.' },
  { key: 'accent_color', label: 'Accent', hint: 'Eyebrow label and the notice rule.' },
  { key: 'footer_background_color', label: 'Footer background', hint: 'The band below the card.' },
  { key: 'footer_text_color', label: 'Footer text', hint: 'Tagline, disclosure and legal lines.' },
  { key: 'footer_link_color', label: 'Footer links', hint: 'Navigation, contact and the opt-out.' },
]

/**
 * An empty palette: every colour unset, which the server reads as INHERIT.
 *
 * Empty rather than a hard-coded hex on purpose. A default here would make a
 * brand-new campaign override its brand's palette from the moment it is
 * created, which is the opposite of what the colour section is for.
 */
function blankColors(): Record<keyof BonusTemplateColors, string> {
  return Object.fromEntries(COLOR_FIELDS.map((f) => [f.key, ''])) as Record<
    keyof BonusTemplateColors,
    string
  >
}

/** The ticket is a row of columns in a 600px email, not a table. */
const MAX_FOOTER_LINKS = 6

const form = reactive<{
  name: string
  /** Which middle the email draws. Chosen on the way in, never mid-edit. */
  layout: BonusTemplateLayout
  site_id: number | null
  casino_id: number | null
  from_name: string
  from_email: string
  /*
   * The message, block by block — the same structure the post-verification
   * promotion has. Each one empty means the block is simply not drawn, so the
   * copy is the only state to keep true; there is no visibility flag beside it.
   */
  subject: string
  preheader: string
  confirmation_text: string
  eyebrow_text: string
  heading: string
  intro_text: string
  hero_image_url: string
  hero_url: string
  top_button_text: string
  top_button_url: string
  cta_button_text: string
  cta_button_url: string
  see_more_button_text: string
  see_more_button_url: string
  see_more_button_color: string
  see_more_button_text_color: string
  highlight_text: string
  offer_terms: BonusTemplateOfferTerm[]
  /** The offer list — only read and only shown under the multi layout. */
  bonus_rows: BonusTemplateRow[]
  row_button_text: string
  row_tile_color: string
  secondary_text: string
  disclaimer_text: string
  responsible_notice_text: string
  footer_tagline: string
  footer_links: BonusTemplateFooterLink[]
  affiliate_disclosure_text: string
  reason_text: string
  age_disclaimer_text: string
  postal_address: string
  contact_email: string
  email_preferences_label: string
  email_preferences_url: string
  copyright_text: string
  unsubscribe_label: string
  /** Null, not 0 — "not set" has to stay distinct from a real size. */
  intro_text_font_size: number | null
  button_text_font_size: number | null
  intro_text_background_color: string
  /** The palette. Empty string means "inherit the brand's colour". */
  colors: Record<keyof BonusTemplateColors, string>
  hidden_blocks: BonusTemplateOptionalBlock[]
  audience: BonusTemplateAudience
  recipient_scope: BonusTemplateScope
  recipient_site_ids: number[]
  delay_days: number
  include_existing: boolean

  /**
   * WHO this campaign is for — the shared targeting, rendered by
   * PromotionTargetingPanel and identical in the post-verification editor.
   *
   * Two exclusive pairs, enforced by the API: Default country XOR a country
   * list, and one free spins type XOR all of them.
   */
  default_country: boolean
  country_ids: number[]
  for_free_spin_offer: boolean
  all_free_spins_types: boolean
  free_spins_type_id: number | null
}>({
  name: '',
  layout: 'single',
  site_id: null,
  casino_id: null,
  from_name: '',
  from_email: '',
  subject: '',
  preheader: '',
  confirmation_text: '',
  eyebrow_text: '',
  heading: '',
  intro_text: '',
  hero_image_url: '',
  hero_url: '',
  top_button_text: '',
  top_button_url: '',
  cta_button_text: '',
  cta_button_url: '',
  see_more_button_text: '',
  see_more_button_url: '',
  see_more_button_color: '',
  see_more_button_text_color: '',
  highlight_text: '',
  offer_terms: [],
  bonus_rows: [],
  row_button_text: '',
  row_tile_color: '',
  secondary_text: '',
  disclaimer_text: '',
  responsible_notice_text: '',
  footer_tagline: '',
  footer_links: [],
  affiliate_disclosure_text: '',
  reason_text: '',
  age_disclaimer_text: '',
  postal_address: '',
  contact_email: '',
  email_preferences_label: '',
  email_preferences_url: '',
  copyright_text: '',
  unsubscribe_label: '',
  intro_text_font_size: null,
  button_text_font_size: null,
  intro_text_background_color: '',
  colors: blankColors(),
  hidden_blocks: [],
  audience: 'newsletter',
  recipient_scope: 'all_sites',
  recipient_site_ids: [],
  delay_days: 3,
  include_existing: false,

  // WHO this campaign is for. The defaults match the API's own column
  // defaults: a campaign that states no targeting is the Default-country one,
  // which is what every campaign was before targeting existed.
  default_country: true,
  country_ids: [],
  for_free_spin_offer: false,
  all_free_spins_types: false,
  free_spins_type_id: null,
})

/** Empty is "no block", and the API wants that as null rather than "". */
function orNull(value: string): string | null {
  return value.trim() === '' ? null : value.trim()
}

/**
 * The message blocks, as the save and the preview both post them.
 *
 * `bonus_rows` rides along although it is not a message BLOCK: both payload
 * types carry it, and splitting it out would mean every caller of this
 * function remembering to add it — which is exactly how the preview and the
 * save come to show two different emails.
 */
function messagePayload(): Partial<BonusTemplateMessage> & { bonus_rows?: BonusTemplateRow[] } {
  return {
    subject: form.subject.trim(),
    preheader: orNull(form.preheader),
    eyebrow_text: orNull(form.eyebrow_text),
    heading: orNull(form.heading),
    // Trimmed at the ends only — the line breaks inside are the paragraphs.
    intro_text: orNull(form.intro_text),
    hero_image_url: orNull(form.hero_image_url),
    hero_url: orNull(form.hero_url),
    cta_button_text: orNull(form.cta_button_text),
    cta_button_url: orNull(form.cta_button_url),
    // Sent for both layouts — this is the one button the multi layout draws.
    see_more_button_text: orNull(form.see_more_button_text),
    see_more_button_url: orNull(form.see_more_button_url),
    see_more_button_color: orNull(form.see_more_button_color),
    see_more_button_text_color: orNull(form.see_more_button_text_color),
    highlight_text: orNull(form.highlight_text),
    // A half-filled row is dropped rather than sent: the server would reject
    // it, and the operator who left it blank meant to leave it out.
    offer_terms: form.offer_terms
      .map((t) => ({ label: t.label.trim(), value: t.value.trim() }))
      .filter((t) => t.label !== '' && t.value !== ''),
    secondary_text: orNull(form.secondary_text),

    /*
     * The offer list, sent WHOLE on every save — the rows are the form, so a
     * save means "these ones". Rows with nothing in them are dropped here
     * rather than posted: the server drops them too, and sending a row the
     * operator left blank would make the saved list differ from the screen.
     */
    bonus_rows: isMulti.value ? cleanRows() : undefined,
    row_button_text: orNull(form.row_button_text),
    row_tile_color: orNull(form.row_tile_color),

    confirmation_text: orNull(form.confirmation_text),
    top_button_text: orNull(form.top_button_text),
    top_button_url: orNull(form.top_button_url),
    disclaimer_text: orNull(form.disclaimer_text),
    responsible_notice_text: orNull(form.responsible_notice_text),

    footer_tagline: orNull(form.footer_tagline),
    // Same rule as the ticket: a half-filled row is dropped rather than sent.
    footer_links: form.footer_links
      .map((l) => ({ label: l.label.trim(), url: l.url.trim() }))
      .filter((l) => l.label !== '' && l.url !== ''),
    affiliate_disclosure_text: orNull(form.affiliate_disclosure_text),
    reason_text: orNull(form.reason_text),
    age_disclaimer_text: orNull(form.age_disclaimer_text),
    postal_address: orNull(form.postal_address),
    contact_email: orNull(form.contact_email),
    email_preferences_label: orNull(form.email_preferences_label),
    email_preferences_url: orNull(form.email_preferences_url),
    copyright_text: orNull(form.copyright_text),
    unsubscribe_label: orNull(form.unsubscribe_label),

    intro_text_font_size: form.intro_text_font_size,
    button_text_font_size: form.button_text_font_size,
    intro_text_background_color: orNull(form.intro_text_background_color),

    /*
     * The palette, one key at a time.
     *
     * Spread rather than listed, and every unset colour posted as null — NOT
     * omitted. Omitting it would leave a colour the operator just cleared at
     * its stored value, so "reset to the brand" would appear to work and then
     * come back on the next load.
     */
    ...(Object.fromEntries(
      COLOR_FIELDS.map((f) => [f.key, orNull(form.colors[f.key])]),
    ) as Partial<BonusTemplateColors>),

    hidden_blocks: [...form.hidden_blocks],
  }
}

function addFooterLink(): void {
  if (form.footer_links.length < MAX_FOOTER_LINKS) form.footer_links.push({ label: '', url: '' })
}

function removeFooterLink(index: number): void {
  form.footer_links.splice(index, 1)
}

/**
 * Hand every colour back to the brand.
 *
 * Clears the campaign's own values rather than writing the inherited ones in:
 * copying them would freeze today's brand palette into the campaign, so a
 * later change to the site's Promotion Emails row would stop reaching it.
 */
function resetColors(): void {
  form.colors = blankColors()
  form.intro_text_background_color = ''
}

/**
 * What an empty field will actually render as — the branding site's value,
 * resolved by the server through the same service the mailer uses.
 *
 * Shown as placeholder text, never written into the field: an operator has to
 * be able to tell "inherited" from "typed", because only the second one
 * survives a change to the brand's own template.
 */
const inherited = computed(() => stored.value?.inherited ?? null)

/** The resolved colour behind an unset picker. */
function inheritedColor(key: keyof BonusTemplateColors): string {
  return inherited.value?.colors?.[key] ?? '#000000'
}

/**
 * The public origin of the brand this campaign sends AS.
 *
 * Handed to ImageUrlField so an uploaded banner is written as
 * `<brand>/media/<path>` — the sending domain in the inbox rather than the API
 * host every one of the 32 sites shares. Null while no brand is chosen, which
 * the field treats as "write the API's own URL".
 */
const brandSiteUrl = computed<string | null>(() => {
  const site = sitesStore.sites.find((s) => s.id === form.site_id)

  return site === undefined ? null : `https://${site.domain}`
})

function addOfferTerm(): void {
  if (form.offer_terms.length < MAX_OFFER_TERMS) form.offer_terms.push({ label: '', value: '' })
}

function removeOfferTerm(index: number): void {
  form.offer_terms.splice(index, 1)
}

/** The ticket is a row of columns in a 600px email, not a table. */
const MAX_OFFER_TERMS = 6

/*
 * ── The multi-casino layout ─────────────────────────────────────────────────
 *
 * One message, several offers: a logo, the lines of terms an editor wrote, and
 * that casino's own button, repeated down the email. The shape is chosen on the
 * list screen ("New campaign" → Several casinos) and arrives here as
 * `?layout=multi`, because it decides which sections this screen shows — asking
 * on the way in is one decision; asking halfway through the copy is a redesign.
 *
 * What it does NOT change: the brand, the sender, the audience, the delay after
 * verification, the once-ever claim and the send history. Those panels are the
 * same panels.
 */
const isMulti = computed(() => form.layout === 'multi')

/** A 600px email, not a page. See BonusTemplate::MAX_BONUS_ROWS. */
const MAX_BONUS_ROWS = 12

const MAX_ROW_LINES = 5

/**
 * The icons the design uses, offered as a palette.
 *
 * Suggestions, never a closed list: the field takes any emoji, and a campaign
 * is free to use none at all.
 */
const ROW_ICONS = ['🎁', '💵', '🖊', '🔄', '🆓', '📝', '⏰', '✅', '🎰', '💎'] as const

function blankRow(): BonusTemplateRow {
  return {
    casino_id: null,
    casino_name: '',
    logo_url: '',
    lines: [],
    button_text: '',
    button_url: '',
  }
}

function addRow(): void {
  if (form.bonus_rows.length < MAX_BONUS_ROWS) form.bonus_rows.push(blankRow())
}

function removeRow(index: number): void {
  form.bonus_rows.splice(index, 1)
}

/** Reordering matters: the list renders top to bottom, in this order. */
function moveRow(index: number, delta: number): void {
  const target = index + delta
  if (target < 0 || target >= form.bonus_rows.length) return
  const [row] = form.bonus_rows.splice(index, 1)
  if (row !== undefined) form.bonus_rows.splice(target, 0, row)
}

function addLine(row: BonusTemplateRow): void {
  if (row.lines.length < MAX_ROW_LINES) row.lines.push({ icon: '', text: '' })
}

function removeLine(row: BonusTemplateRow, index: number): void {
  row.lines.splice(index, 1)
}

/**
 * Picking a casino fills in the three things nobody should paste by hand.
 *
 * The name, the square logo and a first line taken from that casino's own
 * bonus — and only where the operator has not typed their own: a field they
 * changed, or a line they wrote, is never overwritten. The previously chosen
 * casino's values count as "not typed", so switching the casino on a row moves
 * the logo with it instead of stranding the old brand's mark.
 *
 * Not a watcher, because a watcher sees only the new value and this needs both.
 */
function pickRowCasino(row: BonusTemplateRow, id: number | null): void {
  const previous = casinos.value.find((c) => c.id === row.casino_id) ?? null
  const next = id === null ? null : (casinos.value.find((c) => c.id === id) ?? null)

  row.casino_id = id

  if (next === null) return

  if (row.casino_name.trim() === '' || row.casino_name === previous?.name) {
    row.casino_name = next.name
  }

  if (row.logo_url.trim() === '' || row.logo_url === previous?.logo_image_url) {
    row.logo_url = next.logo_image_url
  }

  // A starting line, so a new row is never an empty box: the casino's own
  // headline bonus, which is the one fact the row carries for free.
  if (row.lines.length === 0 && (next.bonuses ?? '').trim() !== '') {
    row.lines.push({ icon: '🎁', text: (next.bonuses ?? '').trim() })
  }
}

/**
 * The rows as they are posted: trimmed, empty lines dropped, and empty rows
 * dropped with them.
 *
 * The server applies the same rule, so sending a row the operator left blank
 * would make the saved list differ from the one on screen — which reads as the
 * editor losing work.
 */
function cleanRows(): BonusTemplateRow[] {
  return form.bonus_rows
    .map((row) => ({
      casino_id: row.casino_id,
      casino_name: row.casino_name.trim(),
      logo_url: row.logo_url.trim(),
      lines: row.lines
        .map((line) => ({ icon: line.icon.trim(), text: line.text.trim() }))
        .filter((line) => line.text !== ''),
      button_text: row.button_text.trim(),
      button_url: row.button_url.trim(),
    }))
    .filter(
      (row) => row.casino_id !== null || row.casino_name !== '' || row.lines.length > 0,
    )
}

/** What a row's button will say, for the placeholder under the field. */
const rowButtonFallback = computed(() =>
  form.row_button_text.trim() !== '' ? form.row_button_text.trim() : 'Play here',
)

/**
 * A row whose casino is no longer in the picker.
 *
 * Casinos are listed only while ACTIVE, so switching one off after a campaign
 * was written leaves the row pointing at an id the dropdown cannot show — and
 * an empty picker over a row that still renders its frozen name and logo reads
 * as the editor having lost the selection. It has not: the email is unaffected.
 */
function rowCasinoMissing(row: BonusTemplateRow): boolean {
  return row.casino_id !== null && !casinos.value.some((c) => c.id === row.casino_id)
}

/** This brand's link for a row's casino — what an empty row URL resolves to. */
function rowCasinoLink(row: BonusTemplateRow): string {
  if (row.casino_id === null) return ''

  return casinos.value.find((c) => c.id === row.casino_id)?.affiliate_url ?? ''
}

/*
 * ONE LIST PER CAMPAIGN.
 *
 * "Both" was removed on 2026-12-28 at the owner's instruction: a template now
 * carries COUNTRIES and a free-spin type, and the two lists answer those
 * questions from different columns — so one template covering both had to be a
 * compromise between them. Somebody who wants both makes two templates, which
 * the Duplicate action on the list screen makes a two-click job.
 *
 * A campaign ALREADY saved as "Both" keeps working and keeps that value; the
 * API grandfathers it so editing one is never refused over a field nobody
 * touched. It just cannot be chosen again — which is why the dropdown may show
 * a value that is not in this list, and why the hint below falls back to a
 * sentence of its own.
 */
const audienceOptions: { label: string; value: BonusTemplateAudience; hint: string }[] = [
  { label: 'Newsletter subscribers', value: 'newsletter', hint: 'People who confirmed a newsletter signup.' },
  { label: 'Registered members', value: 'users', hint: 'Forum accounts with a verified email address.' },
]

const scopeOptions: { label: string; value: BonusTemplateScope }[] = [
  { label: 'Every site in the network', value: 'all_sites' },
  { label: 'Only the sites I choose', value: 'selected_sites' },
]

const siteOptions = computed(() =>
  sitesStore.sites.map((s) => ({ label: s.name, value: s.id as number })),
)

/**
 * One row of the bonus picker.
 *
 * The three parts are kept apart so the dropdown can render them apart — but
 * `label` still concatenates them, because PrimeVue's filter searches the
 * option LABEL and nothing else. The casino belongs in that string: bonus
 * titles repeat across brands ("Daily Cashback" exists on half of them), so
 * the casino is usually how an operator knows which offer they mean.
 */
interface CasinoOptionRow {
  label: string
  value: number | null
  name: string
  bonus: string | null
}

const casinoOptions = computed<CasinoOptionRow[]>(() => [
  {
    label: 'No casino — write the offer by hand',
    value: null,
    name: 'No casino — write the offer by hand',
    bonus: null,
  },
  ...casinos.value.map((c): CasinoOptionRow => {
    const bonus = c.bonuses === null || c.bonuses.trim() === '' ? null : c.bonuses.trim()

    return {
      // The bonus line is IN the label because PrimeVue's filter searches the
      // label and nothing else — an operator who remembers "260 FS" and not
      // which brand ran it should still find the row.
      label: [c.name, bonus].filter((part) => part !== null).join(' — '),
      value: c.id as number | null,
      name: c.name,
      bonus,
    }
  }),
])

/**
 * The row behind the current value, for the collapsed field.
 *
 * `null` deliberately resolves to nothing rather than to the "No casino" row:
 * PrimeVue treats an empty model as unselected and shows the placeholder, and
 * the field should keep saying that.
 */
const pickedOption = computed<CasinoOptionRow | null>(() =>
  form.casino_id === null
    ? null
    : (casinoOptions.value.find((o) => o.value === form.casino_id) ?? null),
)

/** The casino currently picked, for the field table under the picker. */
const pickedCasino = computed(
  () => casinos.value.find((c) => c.id === form.casino_id) ?? null,
)

/**
 * What the `{{bonus_*}}` placeholders will actually resolve to.
 *
 * Read from the SAVED snapshot when there is one, and from the live casino
 * only for a campaign that does not exist yet — which is exactly the rule the
 * server applies. Showing the live casino for a saved campaign would promise
 * values it is not going to send.
 */
const snapshotRows = computed<{ label: string; placeholder: string; value: string }[]>(() => {
  const snap = stored.value?.bonus_snapshot
  const live = pickedCasino.value
  const from = (key: string, liveValue: string | null | undefined): string => {
    if (!isNew.value && snap) return String((snap as Record<string, unknown>)[key] ?? '')
    return liveValue ?? ''
  }

  return [
    { label: 'Casino', placeholder: PH.bonusTitle, value: from('title', live?.name) },
    // THE bonus line, straight off the casino's own edit page.
    { label: 'Bonus', placeholder: PH.bonusAmount, value: from('bonuses', live?.bonuses) },
    /*
     * The five terms of a single OFFER. A casino's headline bonus carries
     * none of them, so they resolve to empty — still listed, because a
     * template written against {{bonus_code}} needs to see that it will
     * render nothing, and the warning under this table names them.
     */
    { label: 'Code', placeholder: PH.bonusCode, value: from('bonus_code', null) },
    { label: 'Wagering', placeholder: PH.bonusWagering, value: from('wagering_requirement', null) },
    { label: 'Min deposit', placeholder: PH.bonusMinDeposit, value: from('min_deposit', null) },
    { label: 'Max cashout', placeholder: PH.bonusMaxCashout, value: from('max_cashout', null) },
    { label: 'Expires', placeholder: PH.bonusExpiry, value: from('expires_at', null) },
    // The casino's link, resolved for this brand. See BonusSnapshot::linkFor().
    { label: 'Casino link', placeholder: PH.bonusUrl, value: from('affiliate_url', live?.affiliate_url) },
  ]
})

/**
 * A saved campaign whose brand has been changed but not saved yet.
 *
 * The table above shows the FROZEN snapshot, so it still holds the old
 * brand's offer link; saving re-points it. Said out loud, because a link
 * that changes on save without a word is how an operator stops trusting the
 * table.
 */
const brandMoveRelinks = computed(
  () =>
    !isNew.value &&
    form.casino_id !== null &&
    stored.value !== null &&
    form.site_id !== stored.value.site_id,
)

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
    await sitesStore.fetchSites()

    if (templateId.value !== null) {
      await load(templateId.value)
    } else {
      /*
       * The shape, from the list screen's button. Anything that is not an
       * explicit `multi` is the original single-casino campaign, so a hand-typed
       * or stale URL can only ever land on the safe one.
       */
      form.layout = route.query.layout === 'multi' ? 'multi' : 'single'

      if (form.layout === 'multi') {
        // One empty offer to type into, and the tile the design uses behind a
        // logo. Both are starting points the operator can change or clear.
        form.bonus_rows = [blankRow()]
        form.row_tile_color = '#000000'
      }

      // A sensible default brand so the preview has something to render.
      form.site_id = sitesStore.sites[0]?.id ?? null
      await prefillSender()
    }

    // After the brand is known, never before: it decides each row's link.
    await Promise.all([loadBonusOptions(), refreshPreview()])
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to load the campaign.', life: 5000 })
  } finally {
    loading.value = false
  }
})

async function load(id: number): Promise<void> {
  const t = await api.getBonusTemplate(id)
  stored.value = t
  // Read off the loaded campaign, not recomputed here — the API knows the whole
  // section, and a client-side guess goes stale the moment somebody else saves.
  overlapsWith.value = t.overlaps_with ?? null
  Object.assign(form, {
    name: t.name,
    layout: t.layout ?? 'single',
    site_id: t.site_id,
    casino_id: t.casino_id,
    from_name: t.from_name,
    from_email: t.from_email,
    subject: t.subject,
    preheader: t.preheader ?? '',
    eyebrow_text: t.eyebrow_text ?? '',
    heading: t.heading ?? '',
    intro_text: t.intro_text ?? '',
    hero_image_url: t.hero_image_url ?? '',
    hero_url: t.hero_url ?? '',
    cta_button_text: t.cta_button_text ?? '',
    cta_button_url: t.cta_button_url ?? '',
    see_more_button_text: t.see_more_button_text ?? '',
    see_more_button_url: t.see_more_button_url ?? '',
    see_more_button_color: t.see_more_button_color ?? '',
    see_more_button_text_color: t.see_more_button_text_color ?? '',
    highlight_text: t.highlight_text ?? '',
    // Fresh objects, for the same reason recipient_site_ids is copied below.
    offer_terms: (t.offer_terms ?? []).map((term) => ({ ...term })),
    // Deep copies, down to the lines: a row shared by reference with the
    // loaded resource would not trip the preview watcher when edited.
    bonus_rows: (t.bonus_rows ?? []).map((row) => ({
      ...row,
      lines: (row.lines ?? []).map((line) => ({ ...line })),
    })),
    row_button_text: t.row_button_text ?? '',
    row_tile_color: t.row_tile_color ?? '',
    secondary_text: t.secondary_text ?? '',

    confirmation_text: t.confirmation_text ?? '',
    top_button_text: t.top_button_text ?? '',
    top_button_url: t.top_button_url ?? '',
    disclaimer_text: t.disclaimer_text ?? '',
    responsible_notice_text: t.responsible_notice_text ?? '',

    footer_tagline: t.footer_tagline ?? '',
    footer_links: (t.footer_links ?? []).map((link) => ({ ...link })),
    affiliate_disclosure_text: t.affiliate_disclosure_text ?? '',
    reason_text: t.reason_text ?? '',
    age_disclaimer_text: t.age_disclaimer_text ?? '',
    postal_address: t.postal_address ?? '',
    contact_email: t.contact_email ?? '',
    email_preferences_label: t.email_preferences_label ?? '',
    email_preferences_url: t.email_preferences_url ?? '',
    copyright_text: t.copyright_text ?? '',
    unsubscribe_label: t.unsubscribe_label ?? '',

    intro_text_font_size: t.intro_text_font_size,
    button_text_font_size: t.button_text_font_size,
    intro_text_background_color: t.intro_text_background_color ?? '',

    // Null stays '' — an unset colour must not become a literal one, or the
    // campaign would stop tracking the brand the first time it is saved.
    colors: Object.fromEntries(
      COLOR_FIELDS.map((f) => [f.key, t[f.key] ?? '']),
    ) as Record<keyof BonusTemplateColors, string>,

    hidden_blocks: [...(t.hidden_blocks ?? [])],

    audience: t.audience,
    // Every field in `form` is posted on save, so one left out here is posted
    // EMPTY — the trap this file already documents for the message blocks.
    default_country: t.default_country ?? true,
    country_ids: [...(t.country_ids ?? [])],
    for_free_spin_offer: t.for_free_spin_offer ?? false,
    all_free_spins_types: t.all_free_spins_types ?? false,
    free_spins_type_id: t.free_spins_type_id ?? null,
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
/**
 * The picker's rows, for the brand currently chosen.
 *
 * The brand is a parameter, not a filter: every bonus stays listed, but its
 * `affiliate_url` is the CASINO's link for that brand — this site's
 * `casino_site` override first, then the casino's own. Fetching it once
 * without the brand would show, and then save, a link the campaign does not
 * send.
 */
async function loadBonusOptions(): Promise<void> {
  casinos.value = await api.listBonusTemplateCasinos(undefined, form.site_id)
}

/**
 * The banner follows the bonus.
 *
 * Picking a bonus drops that bonus's own artwork into the banner field —
 * which is what an offer email is for, and what nobody remembers to do by
 * hand. An image the OPERATOR typed is left alone: only an empty field, or
 * the previous bonus's banner still sitting there, is replaced.
 */
watch(
  () => form.casino_id,
  (next, previous) => {
    if (loading.value) return

    const current = form.hero_image_url.trim()
    const previousBanner = casinos.value.find((c) => c.id === previous)?.banner_image_url ?? ''

    if (current !== '' && current !== previousBanner) return

    form.hero_image_url = casinos.value.find((c) => c.id === next)?.banner_image_url ?? ''
  },
)

/** The chosen bonus's artwork, when it has some and the field is not it. */
const bonusBanner = computed(() => pickedCasino.value?.banner_image_url ?? '')

const bannerDiffersFromBonus = computed(
  () => bonusBanner.value !== '' && form.hero_image_url.trim() !== bonusBanner.value,
)

watch(
  () => form.site_id,
  async () => {
    if (isNew.value) await prefillSender()
    // Skipped while mounting: onMounted fetches once the brand is settled.
    if (! loading.value) await loadBonusOptions()
  },
)

function toPayload(): UpsertBonusTemplatePayload {
  const payload: UpsertBonusTemplatePayload = {
    name: form.name.trim(),
    layout: form.layout,
    site_id: form.site_id ?? undefined,
    casino_id: form.casino_id,
    from_name: form.from_name.trim(),
    from_email: form.from_email.trim(),
    ...messagePayload(),
    audience: form.audience,
    recipient_scope: form.recipient_scope,
    delay_days: form.delay_days,
    include_existing: form.include_existing,

    default_country: form.default_country,
    for_free_spin_offer: form.for_free_spin_offer,
    all_free_spins_types: form.all_free_spins_types,
    free_spins_type_id: form.free_spins_type_id,
  }

  // Only when the campaign is country-targeted. Sending a list alongside
  // Default country is refused by the API — and rightly: it is incoherent on
  // its face rather than merely under-specified.
  if (! form.default_country) {
    payload.country_ids = [...form.country_ids]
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
        layout: form.layout,
        casino_id: form.casino_id,
        from_name: form.from_name,
        from_email: form.from_email,
        ...messagePayload(),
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
            layout: form.layout,
            casino_id: form.casino_id,
            from_name: form.from_name,
            from_email: form.from_email.trim(),
            ...messagePayload(),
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

/**
 * Another live campaign aimed at exactly the same people, by name.
 *
 * Read off the loaded campaign rather than recomputed here: the API is what
 * knows the whole section, and a client-side guess would be wrong the moment
 * somebody else saved a campaign in another tab.
 */
const overlapsWith = ref<string | null>(null)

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
            {{ isNew ? (isMulti ? 'New multi-bonus campaign' : 'New bonus campaign') : form.name || 'Bonus campaign' }}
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
          <div class="mb-3 flex items-center justify-between gap-3">
            <h3 class="text-sm font-semibold text-gray-800">Campaign</h3>
            <!-- The shape, stated and not editable here: it decides which
                 sections this screen shows, so it is chosen on the way in.
                 Duplicating a campaign keeps it. -->
            <Tag
              :value="isMulti ? 'Several casinos' : 'One casino'"
              :severity="isMulti ? 'info' : 'secondary'"
            />
          </div>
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
                {{
                  audienceOptions.find((o) => o.value === form.audience)?.hint
                    ?? 'This campaign was set up to reach both lists. That choice is no longer offered — it keeps working, but a new campaign targets one list.'
                }}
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

            <!-- WHO, narrowed further: country and free spins. The same panel
                 the post-verification editor renders, because one selector
                 picks between the two sections' campaigns and they must offer
                 the same choices in the same words. -->
            <PromotionTargetingPanel :form="form" :errors="fieldErrors" :overlaps-with="overlapsWith" />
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

        <!-- Casino. The SINGLE layout's offer: one brand, told through the
             {{bonus_*}} placeholders. The multi layout replaces this whole
             section with its list, below. -->
        <section v-if="!isMulti" class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <div class="mb-1 flex items-center justify-between gap-3">
            <h3 class="text-sm font-semibold text-gray-800">Casino</h3>
            <Button
              v-if="!isNew && stored?.casino_id"
              label="Refresh from casino"
              icon="pi pi-refresh"
              size="small"
              text
              @click="showRefresh = true"
            />
          </div>
          <p class="mb-3 text-xs text-gray-500">
            Pick the brand this campaign advertises. Its <strong>Bonuses</strong> line — the one on
            the casino's own edit page — is what the message's bonus fields resolve to.
          </p>
          <div class="space-y-3">
            <div>
              <!-- Two lines rather than one long label: the name identifies
                   the brand and the bonus line identifies the campaign, and a
                   run-on "Name — 60% + 260 FS" reads as one string. -->
              <Select
                v-model="form.casino_id"
                :options="casinoOptions"
                option-label="label"
                option-value="value"
                fluid
                filter
                filter-placeholder="Search by casino or bonus"
                placeholder="Choose a casino"
              >
                <template #value="slot">
                  <span v-if="pickedOption === null" class="text-gray-400">
                    {{ slot.placeholder }}
                  </span>
                  <span v-else class="flex min-w-0 items-center gap-2">
                    <span class="truncate text-gray-800">{{ pickedOption.name }}</span>
                    <span
                      v-if="pickedOption.bonus"
                      class="shrink-0 rounded bg-indigo-50 px-1.5 py-0.5 text-xs font-medium text-indigo-700"
                    >
                      {{ pickedOption.bonus }}
                    </span>
                  </span>
                </template>

                <template #option="{ option }: { option: CasinoOptionRow }">
                  <div class="min-w-0">
                    <div class="truncate text-sm text-gray-800">{{ option.name }}</div>
                    <div v-if="option.bonus" class="mt-0.5 truncate text-xs font-medium text-indigo-600">
                      {{ option.bonus }}
                    </div>
                    <div v-else class="mt-0.5 text-xs text-gray-400">No bonus line on this casino</div>
                  </div>
                </template>
              </Select>
              <p v-if="err('casino_id')" class="mt-1 text-xs text-red-600">{{ err('casino_id') }}</p>
            </div>

            <Message v-if="stored?.bonus_is_stale" severity="warn" :closable="false" class="text-xs">
              The casino has been edited since this campaign froze it. Recipients still receive the
              frozen wording below — press <strong>Refresh from casino</strong> to take the new
              values for everyone not yet sent to.
            </Message>

            <!-- What each placeholder will actually resolve to. A dropdown of
                 titles alone makes this a guess. -->
            <div v-if="form.casino_id !== null" class="overflow-hidden rounded-lg border border-gray-200">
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
            <p v-if="brandMoveRelinks" class="text-xs text-amber-700">
              The offer link belongs to the brand. Saving re-points it at
              <strong>{{ brandName }}</strong>'s affiliate URL for this casino; everything else
              above stays frozen.
            </p>
            <p v-if="form.casino_id !== null && emptySnapshotFields.length > 0" class="text-xs text-gray-500">
              Empty fields render as nothing at all — no placeholder text and no “N/A”. Avoid
              using {{ emptySnapshotFields.join(', ') }} in the copy, or fill them in on the offer.
            </p>
          </div>
        </section>

        <!-- ── Offers (the multi-casino layout) ──
             The middle of the message: one row per casino, each a logo, the
             lines of terms you write and its own button. The rows render in
             this order, separated by a rule, exactly as they read here. -->
        <section v-if="isMulti" class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <div class="mb-1 flex items-center justify-between gap-3">
            <h3 class="text-sm font-semibold text-gray-800">Offers</h3>
            <Button
              label="Add offer"
              icon="pi pi-plus"
              size="small"
              text
              :disabled="form.bonus_rows.length >= MAX_BONUS_ROWS"
              @click="addRow"
            />
          </div>
          <p class="mb-3 text-xs text-gray-500">
            Up to {{ MAX_BONUS_ROWS }} casinos in one email. Picking a casino fills in its name,
            its logo and a first line from its bonus — the rest of the lines are yours to write,
            because the terms of a campaign are not on the casino record.
          </p>

          <div class="space-y-3">
            <p v-if="form.bonus_rows.length === 0" class="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              No offers yet. A multi-bonus campaign cannot be activated while this list is empty.
            </p>

            <div
              v-for="(row, i) in form.bonus_rows"
              :key="i"
              class="rounded-lg border border-gray-200 bg-gray-50/60 p-3"
            >
              <div class="mb-2 flex items-center justify-between gap-2">
                <span class="text-xs font-semibold text-gray-700">Offer {{ i + 1 }}</span>
                <div class="flex items-center gap-1">
                  <Button
                    v-tooltip.top="'Move up'"
                    icon="pi pi-arrow-up"
                    size="small"
                    text
                    severity="secondary"
                    :disabled="i === 0"
                    @click="moveRow(i, -1)"
                  />
                  <Button
                    v-tooltip.top="'Move down'"
                    icon="pi pi-arrow-down"
                    size="small"
                    text
                    severity="secondary"
                    :disabled="i === form.bonus_rows.length - 1"
                    @click="moveRow(i, 1)"
                  />
                  <Button
                    v-tooltip.top="'Remove this offer'"
                    icon="pi pi-trash"
                    size="small"
                    text
                    severity="danger"
                    @click="removeRow(i)"
                  />
                </div>
              </div>

              <div class="space-y-2">
                <div>
                  <label class="mb-1 block text-xs font-medium text-gray-600">Casino</label>
                  <!-- Not v-model: filling the name and logo needs the casino
                       that WAS chosen as well as the one now picked. -->
                  <Select
                    :model-value="row.casino_id"
                    :options="casinoOptions"
                    option-label="label"
                    option-value="value"
                    fluid
                    filter
                    filter-placeholder="Search by casino or bonus"
                    placeholder="Choose a casino"
                    @update:model-value="(id: number | null) => pickRowCasino(row, id)"
                  />
                  <p v-if="rowCasinoMissing(row)" class="mt-1 text-xs text-amber-700">
                    This row's casino is switched off, so it is not in the list any more. The row
                    still sends its saved name, logo and link — picking another casino replaces
                    them.
                  </p>
                  <p v-else class="mt-1 text-xs text-gray-400">
                    The button goes to this brand's affiliate link unless you give the row its own.
                  </p>
                </div>

                <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label class="mb-1 block text-xs font-medium text-gray-600">Name</label>
                    <InputText v-model="row.casino_name" fluid placeholder="Shown when there is no logo" />
                  </div>
                  <div>
                    <label class="mb-1 block text-xs font-medium text-gray-600">Logo</label>
                    <ImageUrlField
                      v-model="row.logo_url"
                      :site-url="brandSiteUrl"
                      placeholder="https://… (or upload)"
                    />
                    <p class="mt-1 text-xs text-gray-400">Square mark, around 150×150.</p>
                  </div>
                </div>

                <div>
                  <div class="mb-1 flex items-center justify-between">
                    <label class="block text-xs font-medium text-gray-600">Lines</label>
                    <Button
                      label="Add line"
                      icon="pi pi-plus"
                      size="small"
                      text
                      :disabled="row.lines.length >= MAX_ROW_LINES"
                      @click="addLine(row)"
                    />
                  </div>
                  <p v-if="row.lines.length === 0" class="text-xs text-gray-400">
                    No lines — the row will show this casino's own bonus line instead. Add up to
                    {{ MAX_ROW_LINES }}, e.g. 19% Cashback · Valid for up to €10.000 · Code:
                    AGBLAZE19.
                  </p>
                  <div v-for="(line, j) in row.lines" :key="j" class="mb-1.5 flex items-center gap-2">
                    <InputText
                      v-model="line.icon"
                      class="w-16 text-center"
                      maxlength="4"
                      placeholder="🎁"
                    />
                    <InputText v-model="line.text" class="flex-1" placeholder="19% Cashback" />
                    <Button icon="pi pi-trash" size="small" text severity="danger" @click="removeLine(row, j)" />
                  </div>
                  <!-- Suggestions, not a closed list: the field takes any
                       emoji, and a row is free to use none. -->
                  <div v-if="row.lines.length > 0" class="mt-1 flex flex-wrap items-center gap-1">
                    <span class="text-xs text-gray-400">Icons:</span>
                    <span v-for="icon in ROW_ICONS" :key="icon" class="text-sm">{{ icon }}</span>
                    <span class="text-xs text-gray-400">— copy one into the small field.</span>
                  </div>
                </div>

                <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label class="mb-1 block text-xs font-medium text-gray-600">Button text</label>
                    <InputText v-model="row.button_text" fluid :placeholder="rowButtonFallback" />
                  </div>
                  <div>
                    <label class="mb-1 block text-xs font-medium text-gray-600">Button link</label>
                    <InputText
                      v-model="row.button_url"
                      fluid
                      :placeholder="rowCasinoLink(row) || 'https://example.com/offer'"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <p v-if="err('bonus_rows')" class="mt-2 text-xs text-red-600">{{ err('bonus_rows') }}</p>

          <!-- Applies to every row, because in this design they all look the
               same. A row may still say something else. -->
          <div class="mt-4 grid grid-cols-1 gap-3 border-t border-gray-100 pt-3 sm:grid-cols-2">
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-600">Button label (all rows)</label>
              <InputText v-model="form.row_button_text" fluid placeholder="Play here" />
              <p class="mt-1 text-xs text-gray-400">Empty says “Play here”.</p>
              <p v-if="err('row_button_text')" class="mt-1 text-xs text-red-600">{{ err('row_button_text') }}</p>
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-600">Logo tile</label>
              <div class="flex items-center gap-2">
                <input
                  type="color"
                  class="h-9 w-12 shrink-0 cursor-pointer rounded border border-gray-300"
                  :value="form.row_tile_color === '' ? '#000000' : form.row_tile_color"
                  @input="form.row_tile_color = ($event.target as HTMLInputElement).value"
                />
                <Button
                  v-if="form.row_tile_color !== ''"
                  label="None"
                  size="small"
                  text
                  severity="secondary"
                  @click="form.row_tile_color = ''"
                />
              </div>
              <p class="mt-1 text-xs text-gray-400">
                The square behind each logo. Most casino marks are light on black — set it to None
                for logos that already have a background.
              </p>
              <p v-if="err('row_tile_color')" class="mt-1 text-xs text-red-600">{{ err('row_tile_color') }}</p>
            </div>
          </div>
        </section>

        <!-- ── Subject & preview ── -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="mb-1 text-sm font-semibold text-gray-800">Subject &amp; preview</h3>
          <!-- Said once, above the first field that takes one, rather than
               repeated under each of the nine blocks below. -->
          <p class="mb-3 rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-700">
            Placeholders: <code class="font-mono">{{ GENERAL_PLACEHOLDERS }}</code
            >. Bonus fields: <code class="font-mono">{{ BONUS_PLACEHOLDERS }}</code
            >. Intro and closing text also support <code class="font-mono">**bold**</code>.
            <span class="mt-1 block">Leave a field empty and its block is left out of the email.</span>
          </p>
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
              <p v-if="err('preheader')" class="mt-1 text-xs text-red-600">{{ err('preheader') }}</p>
            </div>
            <!-- No "Header brand text" field, and no header band in the
                 email: the after-verification promotion opens with a coloured
                 brand strip and this template deliberately does not. -->
            <div>
              <OptionalBlockLabel
                label="Confirmation strip"
                block="confirmation_text"
                v-model:hidden="form.hidden_blocks"
              />
              <InputText v-model="form.confirmation_text" fluid placeholder="✓ Your exclusive offer is unlocked" />
              <p class="mt-1 text-xs text-gray-400">
                One line at the top of the card. Empty leaves the strip out.
              </p>
              <p v-if="err('confirmation_text')" class="mt-1 text-xs text-red-600">{{ err('confirmation_text') }}</p>
            </div>
          </div>
        </section>

        <!-- ── Body ── -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="mb-1 text-sm font-semibold text-gray-800">Body</h3>
          <p v-if="isMulti" class="mb-3 text-xs text-gray-400">
            The heading is centred <strong>under</strong> the banner, like a newsletter masthead,
            and the intro introduces the list. The closing text sits below the last offer.
          </p>
          <p v-else class="mb-3 text-xs text-gray-400">
            Heading and intro are rendered <strong>above</strong> the banner, so the message still
            reads when a mail client blocks images. The closing text sits under the offer.
          </p>
          <div class="space-y-3">
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-600">Eyebrow label</label>
              <InputText v-model="form.eyebrow_text" fluid placeholder="Exclusive subscriber offer" />
              <p class="mt-1 text-xs text-gray-400">Small uppercase line above the heading.</p>
              <p v-if="err('eyebrow_text')" class="mt-1 text-xs text-red-600">{{ err('eyebrow_text') }}</p>
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-600">Heading</label>
              <InputText v-model="form.heading" fluid placeholder="Your {{bonus_title}} is waiting" />
              <p v-if="err('heading')" class="mt-1 text-xs text-red-600">{{ err('heading') }}</p>
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-600">Intro text</label>
              <Textarea v-model="form.intro_text" rows="5" auto-resize fluid />
              <p v-if="err('intro_text')" class="mt-1 text-xs text-red-600">{{ err('intro_text') }}</p>
              <p v-else class="mt-1 text-xs text-gray-400">
                HTML is escaped, so paste plain text. Line breaks are kept.
              </p>
            </div>
            <div>
              <OptionalBlockLabel
                label="Closing text"
                block="secondary_text"
                v-model:hidden="form.hidden_blocks"
              />
              <Textarea v-model="form.secondary_text" rows="3" auto-resize fluid />
              <p class="mt-1 text-xs text-gray-400">Reassurance, after the offer.</p>
              <p v-if="err('secondary_text')" class="mt-1 text-xs text-red-600">{{ err('secondary_text') }}</p>
            </div>
            <div>
              <OptionalBlockLabel
                label="Disclaimer"
                block="disclaimer_text"
                v-model:hidden="form.hidden_blocks"
              />
              <Textarea
                v-model="form.disclaimer_text"
                rows="2"
                auto-resize
                fluid
                :placeholder="inherited?.disclaimer_text ?? ''"
              />
              <p class="mt-1 text-xs text-gray-400">
                Fine print about the offer. Empty uses the brand's Promotion Email wording — to drop
                the line entirely, use Remove.
              </p>
              <p v-if="err('disclaimer_text')" class="mt-1 text-xs text-red-600">{{ err('disclaimer_text') }}</p>
            </div>
            <div>
              <OptionalBlockLabel
                label="Responsible gambling notice"
                block="responsible_notice_text"
                v-model:hidden="form.hidden_blocks"
              />
              <Textarea
                v-model="form.responsible_notice_text"
                rows="2"
                auto-resize
                fluid
                placeholder="**18+ · Gamble responsibly.** Set a limit before you play."
              />
              <p class="mt-1 text-xs text-gray-400">
                Rendered in its own ruled block, away from the offer copy.
              </p>
              <p v-if="err('responsible_notice_text')" class="mt-1 text-xs text-red-600">{{ err('responsible_notice_text') }}</p>
            </div>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label class="mb-1 block text-xs font-medium text-gray-600">Intro size (px)</label>
                <InputNumber
                  v-model="form.intro_text_font_size"
                  :min="12"
                  :max="32"
                  show-buttons
                  fluid
                  placeholder="16"
                />
                <p v-if="err('intro_text_font_size')" class="mt-1 text-xs text-red-600">{{ err('intro_text_font_size') }}</p>
              </div>
              <div>
                <label class="mb-1 block text-xs font-medium text-gray-600">Button label size (px)</label>
                <InputNumber
                  v-model="form.button_text_font_size"
                  :min="12"
                  :max="24"
                  show-buttons
                  fluid
                  placeholder="16"
                />
                <p v-if="err('button_text_font_size')" class="mt-1 text-xs text-red-600">{{ err('button_text_font_size') }}</p>
              </div>
              <div>
                <label class="mb-1 block text-xs font-medium text-gray-600">Intro panel</label>
                <div class="flex items-center gap-2">
                  <input
                    type="color"
                    class="h-9 w-12 shrink-0 cursor-pointer rounded border border-gray-300"
                    :value="form.intro_text_background_color === '' ? '#ffffff' : form.intro_text_background_color"
                    @input="form.intro_text_background_color = ($event.target as HTMLInputElement).value"
                  />
                  <Button
                    v-if="form.intro_text_background_color !== ''"
                    label="None"
                    size="small"
                    text
                    severity="secondary"
                    @click="form.intro_text_background_color = ''"
                  />
                </div>
                <p class="mt-1 text-xs text-gray-400">Panel behind the intro. None by default.</p>
              </div>
            </div>
          </div>
        </section>

        <!-- ── Banner & buttons ── -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="mb-1 text-sm font-semibold text-gray-800">
            {{ isMulti ? 'Banner' : 'Banner &amp; button' }}
          </h3>
          <p v-if="isMulti" class="mb-3 text-xs text-gray-400">
            The masthead at the very top of the email, above the headline. Each offer below
            carries its own button, so there is no global one here.
          </p>
          <p v-else class="mb-3 text-xs text-gray-400">
            Choosing a bonus fills the banner with that bonus's own image. Type over it for a
            different one.
          </p>
          <div class="space-y-3">
            <div>
              <OptionalBlockLabel
                label="Banner image URL"
                block="hero_image_url"
                remove-label="Remove image"
                v-model:hidden="form.hidden_blocks"
              />
              <!-- Upload, or paste a URL. Uploading stores the file on our own
                   disk and writes the BRAND's link here, so the mail points at
                   a host we control rather than at the affiliate's — see
                   ImageUrlField. The thumbnail comes with it. -->
              <ImageUrlField
                v-model="form.hero_image_url"
                :site-url="brandSiteUrl"
                placeholder="https://… (or upload)"
              />
              <p v-if="err('hero_image_url')" class="mt-1 text-xs text-red-600">{{ err('hero_image_url') }}</p>
              <p v-else class="mt-1 text-xs text-gray-400">
                Recommended <strong>600×300</strong>. Empty leaves the banner out entirely.
              </p>
              <Button
                v-if="bannerDiffersFromBonus"
                label="Use this bonus's banner"
                icon="pi pi-image"
                size="small"
                text
                class="mt-1"
                @click="form.hero_image_url = bonusBanner"
              />
            </div>
            <div>
              <OptionalBlockLabel
                label="Banner link"
                block="hero_url"
                remove-label="Remove link"
                v-model:hidden="form.hidden_blocks"
              />
              <InputText v-model="form.hero_url" fluid placeholder="https://example.com/offer" />
              <p class="mt-1 text-xs text-gray-400">
                Empty sends the banner to the casino link above — which is almost always right.
              </p>
              <p v-if="err('hero_url')" class="mt-1 text-xs text-red-600">{{ err('hero_url') }}</p>
            </div>
            <!-- Single layout only: the multi layout draws no global
                 buttons, because every offer row carries its own. -->
            <div v-if="!isMulti" class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <OptionalBlockLabel
                  label="Top button text"
                  block="top_button_text"
                  v-model:hidden="form.hidden_blocks"
                />
                <InputText v-model="form.top_button_text" fluid placeholder="See the offer" />
                <p class="mt-1 text-xs text-gray-400">Sits under the banner. Empty hides it.</p>
                <p v-if="err('top_button_text')" class="mt-1 text-xs text-red-600">{{ err('top_button_text') }}</p>
              </div>
              <div>
                <OptionalBlockLabel
                  label="Top button link"
                  block="top_button_url"
                  remove-label="Remove link"
                  v-model:hidden="form.hidden_blocks"
                />
                <InputText v-model="form.top_button_url" fluid placeholder="https://example.com/offer" />
                <p class="mt-1 text-xs text-gray-400">Empty uses the casino link.</p>
                <p v-if="err('top_button_url')" class="mt-1 text-xs text-red-600">{{ err('top_button_url') }}</p>
              </div>
            </div>
            <div v-if="!isMulti" class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label class="mb-1 block text-xs font-medium text-gray-600">Button text</label>
                <InputText v-model="form.cta_button_text" fluid placeholder="Claim {{bonus_amount}}" />
                <p class="mt-1 text-xs text-gray-400">Empty hides the button.</p>
                <p v-if="err('cta_button_text')" class="mt-1 text-xs text-red-600">{{ err('cta_button_text') }}</p>
              </div>
              <div>
                <label class="mb-1 block text-xs font-medium text-gray-600">Button link</label>
                <InputText v-model="form.cta_button_url" fluid placeholder="https://example.com/offer" />
                <p class="mt-1 text-xs text-gray-400">Empty uses the casino link.</p>
                <p v-if="err('cta_button_url')" class="mt-1 text-xs text-red-600">{{ err('cta_button_url') }}</p>
              </div>
            </div>

            <!-- "See more" — NO v-if, unlike the two groups above.
                 The top button and the CTA belong to the single layout, where
                 there is one offer to point at; in the multi layout every row
                 carries its own button and a global one would read as another
                 offer. This button points AWAY from the offers and sits under
                 them, so both layouts draw it and both layouts offer it here. -->
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <OptionalBlockLabel
                  label="See more button text"
                  block="see_more_button_text"
                  v-model:hidden="form.hidden_blocks"
                />
                <InputText v-model="form.see_more_button_text" fluid placeholder="See more offers" />
                <p class="mt-1 text-xs text-gray-400">
                  Sits under the offer{{ isMulti ? ' list' : '' }}. Needs the link beside it, or it is not drawn.
                </p>
                <p v-if="err('see_more_button_text')" class="mt-1 text-xs text-red-600">{{ err('see_more_button_text') }}</p>
              </div>
              <div>
                <OptionalBlockLabel
                  label="See more button link"
                  block="see_more_button_url"
                  remove-label="Remove link"
                  v-model:hidden="form.hidden_blocks"
                />
                <InputText v-model="form.see_more_button_url" fluid placeholder="https://example.com/bonuses" />
                <p class="mt-1 text-xs text-gray-400">
                  <strong>Empty hides the button</strong> — unlike the others, this one never falls back to the casino link.
                </p>
                <p v-if="err('see_more_button_url')" class="mt-1 text-xs text-red-600">{{ err('see_more_button_url') }}</p>
              </div>
            </div>

            <!-- Its colours. Both optional, and both say what "unset" means,
                 because for these two it is not the same answer: no fill leaves
                 the button outlined, while no label colour means the accent. -->
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label class="mb-1 block text-xs font-medium text-gray-600">See more button fill</label>
                <div class="flex items-center gap-2">
                  <input
                    type="color"
                    class="h-9 w-12 shrink-0 cursor-pointer rounded border border-gray-300"
                    :value="form.see_more_button_color === '' ? '#ffffff' : form.see_more_button_color"
                    @input="form.see_more_button_color = ($event.target as HTMLInputElement).value"
                  />
                  <Button
                    v-if="form.see_more_button_color !== ''"
                    label="None"
                    size="small"
                    text
                    severity="secondary"
                    @click="form.see_more_button_color = ''"
                  />
                </div>
                <p class="mt-1 text-xs text-gray-400">None leaves the button outlined. A colour makes it solid.</p>
                <p v-if="err('see_more_button_color')" class="mt-1 text-xs text-red-600">{{ err('see_more_button_color') }}</p>
              </div>
              <div>
                <label class="mb-1 block text-xs font-medium text-gray-600">See more button text &amp; outline</label>
                <div class="flex items-center gap-2">
                  <input
                    type="color"
                    class="h-9 w-12 shrink-0 cursor-pointer rounded border border-gray-300"
                    :value="form.see_more_button_text_color === '' ? '#ffffff' : form.see_more_button_text_color"
                    @input="form.see_more_button_text_color = ($event.target as HTMLInputElement).value"
                  />
                  <Button
                    v-if="form.see_more_button_text_color !== ''"
                    label="None"
                    size="small"
                    text
                    severity="secondary"
                    @click="form.see_more_button_text_color = ''"
                  />
                </div>
                <p class="mt-1 text-xs text-gray-400">
                  The label and the outline around it. None uses the accent colour.
                </p>
                <p v-if="err('see_more_button_text_color')" class="mt-1 text-xs text-red-600">{{ err('see_more_button_text_color') }}</p>
              </div>
            </div>
          </div>
        </section>

        <!-- ── Offer ticket ──
             Single layout only: in the multi layout every row carries its own
             boxed terms, and a ticket above them would be a seventh offer in a
             message about six. -->
        <section v-if="!isMulti" class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="mb-1 text-sm font-semibold text-gray-800">Offer ticket</h3>
          <p class="mb-3 text-xs text-gray-400">
            The boxed callout under the banner: the bonus amount over the terms somebody checks
            before clicking. Leave both empty to hide the box.
          </p>
          <div class="space-y-3">
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-600">Bonus amount</label>
              <InputText v-model="form.highlight_text" fluid placeholder="{{bonus_amount}}" />
              <p class="mt-1 text-xs text-gray-400">
                The big line at the top of the ticket. <code class="font-mono">{{ PH.bonusAmount }}</code>
                fills it from the bonus.
              </p>
              <p v-if="err('highlight_text')" class="mt-1 text-xs text-red-600">{{ err('highlight_text') }}</p>
            </div>
            <div>
              <div class="mb-1 flex items-center justify-between">
                <label class="block text-xs font-medium text-gray-600">Ticket terms (columns)</label>
                <Button
                  label="Add term"
                  icon="pi pi-plus"
                  size="small"
                  text
                  :disabled="form.offer_terms.length >= MAX_OFFER_TERMS"
                  @click="addOfferTerm"
                />
              </div>
              <p v-if="form.offer_terms.length === 0" class="text-xs text-gray-400">
                No terms. Add up to {{ MAX_OFFER_TERMS }}, e.g. Wagering / {{ PH.bonusWagering }},
                Min deposit / {{ PH.bonusMinDeposit }}, Ends / {{ PH.bonusExpiry }}.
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

        <!-- ── Footer ──
             Everything below the message card. The three identity lines fall
             back to the brand's Promotion Emails row when left empty, which is
             what every campaign did before this section existed — so clearing
             one restores the brand's version rather than removing the line.
             Remove is what removes it. -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="mb-1 text-sm font-semibold text-gray-800">Footer</h3>
          <p class="mb-3 text-xs text-gray-400">
            Empty fields marked <em>inherited</em> use the brand's Promotion Email. Use
            <strong>Remove</strong> to leave a line out instead — clearing the text brings the
            brand's version back.
          </p>
          <div class="space-y-3">
            <div>
              <OptionalBlockLabel
                label="Footer tagline"
                block="footer_tagline"
                v-model:hidden="form.hidden_blocks"
              />
              <Textarea
                v-model="form.footer_tagline"
                rows="2"
                auto-resize
                fluid
                :placeholder="`${PH.siteName} — an independent guide to online casinos.`"
              />
              <p v-if="err('footer_tagline')" class="mt-1 text-xs text-red-600">{{ err('footer_tagline') }}</p>
            </div>

            <div>
              <div class="mb-1 flex items-center justify-between">
                <label class="block text-xs font-medium text-gray-600">Footer links</label>
                <Button
                  label="Add link"
                  icon="pi pi-plus"
                  size="small"
                  text
                  :disabled="form.footer_links.length >= MAX_FOOTER_LINKS"
                  @click="addFooterLink"
                />
              </div>
              <p v-if="form.footer_links.length === 0" class="text-xs text-gray-400">
                No links. Add up to {{ MAX_FOOTER_LINKS }}, e.g. About / {{ PH.siteUrl }}/about.
              </p>
              <div v-for="(link, i) in form.footer_links" :key="i" class="mb-2 flex items-center gap-2">
                <InputText v-model="link.label" class="w-2/5" placeholder="Label (e.g. Privacy Policy)" />
                <InputText v-model="link.url" class="flex-1" placeholder="https://…" />
                <Button icon="pi pi-trash" size="small" text severity="danger" @click="removeFooterLink(i)" />
              </div>
              <p v-if="err('footer_links')" class="mt-1 text-xs text-red-600">{{ err('footer_links') }}</p>
            </div>

            <div>
              <OptionalBlockLabel
                label="Affiliate disclosure"
                block="affiliate_disclosure_text"
                v-model:hidden="form.hidden_blocks"
              />
              <Textarea
                v-model="form.affiliate_disclosure_text"
                rows="2"
                auto-resize
                fluid
                placeholder="Some links in this email earn us a commission, which never influences a rating."
              />
              <p v-if="err('affiliate_disclosure_text')" class="mt-1 text-xs text-red-600">{{ err('affiliate_disclosure_text') }}</p>
            </div>

            <div>
              <OptionalBlockLabel
                label="Reason for receipt"
                block="reason_text"
                v-model:hidden="form.hidden_blocks"
              />
              <InputText
                v-model="form.reason_text"
                fluid
                placeholder="You're getting this because you confirmed your subscription."
              />
              <p class="mt-1 text-xs text-gray-400">
                Reminds the reader they opted in, so they reach for Unsubscribe instead of Spam.
              </p>
              <p v-if="err('reason_text')" class="mt-1 text-xs text-red-600">{{ err('reason_text') }}</p>
            </div>

            <div>
              <OptionalBlockLabel
                label="Age disclaimer"
                block="age_disclaimer_text"
                v-model:hidden="form.hidden_blocks"
              />
              <InputText
                v-model="form.age_disclaimer_text"
                fluid
                placeholder="18+ only. Gambling can be addictive — play responsibly."
              />
              <p v-if="err('age_disclaimer_text')" class="mt-1 text-xs text-red-600">{{ err('age_disclaimer_text') }}</p>
            </div>

            <div>
              <OptionalBlockLabel
                label="Postal address"
                block="postal_address"
                v-model:hidden="form.hidden_blocks"
              />
              <InputText
                v-model="form.postal_address"
                fluid
                :placeholder="inherited?.postal_address || 'Inherited from the brand'"
              />
              <p class="mt-1 text-xs text-gray-400">
                CAN-SPAM requires a real one, and mailbox providers weigh it for inbox placement.
              </p>
              <p v-if="err('postal_address')" class="mt-1 text-xs text-red-600">{{ err('postal_address') }}</p>
            </div>

            <div>
              <OptionalBlockLabel
                label="Contact email"
                block="contact_email"
                v-model:hidden="form.hidden_blocks"
              />
              <InputText
                v-model="form.contact_email"
                fluid
                :placeholder="inherited?.contact_email || 'Inherited from the brand'"
              />
              <p class="mt-1 text-xs text-gray-400">A monitored mailbox that accepts replies.</p>
              <p v-if="err('contact_email')" class="mt-1 text-xs text-red-600">{{ err('contact_email') }}</p>
            </div>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <OptionalBlockLabel
                  label="Email preferences label"
                  block="email_preferences_label"
                  v-model:hidden="form.hidden_blocks"
                />
                <InputText v-model="form.email_preferences_label" fluid placeholder="Email preferences" />
                <p v-if="err('email_preferences_label')" class="mt-1 text-xs text-red-600">{{ err('email_preferences_label') }}</p>
              </div>
              <div>
                <OptionalBlockLabel
                  label="Email preferences URL"
                  block="email_preferences_url"
                  remove-label="Remove link"
                  v-model:hidden="form.hidden_blocks"
                />
                <InputText v-model="form.email_preferences_url" fluid :placeholder="`${PH.siteUrl}/email-preferences`" />
                <p v-if="err('email_preferences_url')" class="mt-1 text-xs text-red-600">{{ err('email_preferences_url') }}</p>
              </div>
            </div>

            <div>
              <OptionalBlockLabel
                label="Copyright line"
                block="copyright_text"
                v-model:hidden="form.hidden_blocks"
              />
              <InputText
                v-model="form.copyright_text"
                fluid
                :placeholder="inherited?.copyright_text || `© ${PH.year} ${PH.siteName}`"
              />
              <p v-if="err('copyright_text')" class="mt-1 text-xs text-red-600">{{ err('copyright_text') }}</p>
            </div>

            <!-- NOT an optional block, and that is deliberate: the opt-out link
                 itself is never removable. Only its wording is editable. -->
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-600">Unsubscribe label</label>
              <InputText
                v-model="form.unsubscribe_label"
                fluid
                placeholder="Unsubscribe from this casino's offers"
              />
              <p class="mt-1 text-xs text-gray-400">
                The link is always shown. Empty names the casino, because this opt-out stops
                <strong>this brand's</strong> campaigns and leaves the newsletter running — a bare
                “Unsubscribe” would promise more than it does.
              </p>
              <p v-if="err('unsubscribe_label')" class="mt-1 text-xs text-red-600">{{ err('unsubscribe_label') }}</p>
            </div>
          </div>
        </section>

        <!-- ── Colours ──
             Every picker starts on the brand's colour. Touching one makes this
             campaign own it; Reset hands them all back, so a later change to
             the brand's palette reaches this campaign again. -->
        <section class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <div class="mb-1 flex items-center justify-between">
            <h3 class="text-sm font-semibold text-gray-800">Colours</h3>
            <Button
              label="Reset to brand"
              icon="pi pi-replay"
              size="small"
              text
              severity="secondary"
              @click="resetColors"
            />
          </div>
          <p class="mb-3 text-xs text-gray-400">
            Each colour is inherited from the brand's Promotion Email until you set it here.
            <strong>Reset to brand</strong> clears them again — it does not copy today's values in,
            so the campaign keeps following the brand.
          </p>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div v-for="field in COLOR_FIELDS" :key="field.key">
              <label class="mb-1 block text-xs font-medium text-gray-600">{{ field.label }}</label>
              <div class="flex items-center gap-2">
                <input
                  type="color"
                  class="h-9 w-12 shrink-0 cursor-pointer rounded border border-gray-300"
                  :value="form.colors[field.key] === '' ? inheritedColor(field.key) : form.colors[field.key]"
                  @input="form.colors[field.key] = ($event.target as HTMLInputElement).value"
                />
                <InputText
                  v-model="form.colors[field.key]"
                  class="flex-1"
                  :placeholder="inheritedColor(field.key)"
                />
              </div>
              <p class="mt-1 text-xs text-gray-400">
                {{ field.hint }}
                <span v-if="form.colors[field.key] === ''" class="text-gray-300">· inherited</span>
              </p>
              <p v-if="err(field.key)" class="mt-1 text-xs text-red-600">{{ err(field.key) }}</p>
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
