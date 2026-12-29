<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { BonusCategory } from '@shared/types/bonusCategory'
import type { FreeSpinsType } from '@shared/types/freeSpinsType'
import Checkbox from 'primevue/checkbox'
import InputText from 'primevue/inputtext'
import InputNumber from 'primevue/inputnumber'
import Select from 'primevue/select'
import ToggleSwitch from 'primevue/toggleswitch'
import ImageDropzone from '@/components/ImageDropzone.vue'
import RichTextEditor from '@/components/RichTextEditor.vue'
import type { Casino } from '@shared/types/casino'

export interface SpecialOfferFormModel {
  casino_id: number | null
  bonus_category_id: number | null
  title: string
  /**
   * The admin's own label for this offer. Optional, and never published —
   * the public side reads `title` exactly as it always has.
   */
  name: string | null
  /**
   * The public address, editable while EDITING only.
   *
   * Absent on create: there is no address yet, and one is generated from the
   * title when the row is saved. After that it stands still — a rename never
   * moves it. See the field below.
   */
  slug?: string | null
  image_path: string | null
  banner_image: string | null
  bonuses: string | null
  affiliate_url: string | null
  description: string | null
  rating: number
  sort_order: number
  active: boolean
  // Structured bonus terms — all optional. An offer with none renders exactly
  // as it did before this section existed.
  wagering_requirement: string | null
  min_deposit: string | null
  max_cashout: string | null
  bonus_code: string | null
  expires_at: string | null
  terms_url: string | null
  /** Keep out of search results: noindex on the offer page, absent from the sitemap. */
  noindex: boolean
  /**
   * Default-site SEO, and every other site's fallback. Empty: the page title
   * comes from the site's pattern, and the API derives one where it needs it.
   */
  meta_title: string | null
  meta_description: string | null
  /**
   * FREE SPINS — only meaningful while the bonus category IS Special Offers.
   *
   * The pair travels together and the server keeps it coherent: ticked requires
   * a type, unticked forbids one, and moving the offer to another category
   * clears both. This form mirrors those rules so an editor never submits a
   * state the API has to correct, but the API is what enforces them.
   */
  is_free_spin_offer: boolean
  free_spins_type_id: number | null
}

const props = defineProps<{
  form: SpecialOfferFormModel
  casinos: Casino[]
  errors?: Record<string, string>
  bonusCategories?: BonusCategory[]
  /**
   * Every free spins type, for the select that appears when the offer is marked
   * as a free-spin offer. Optional: a screen that does not load them simply
   * never shows the section, which is better than showing an empty dropdown.
   */
  freeSpinsTypes?: FreeSpinsType[]
  /** Edit screens only — a new offer has no address to change yet. */
  showSlug?: boolean
}>()

/*
 * ── "IS FREE SPIN OFFER" ───────────────────────────────────────────────────
 *
 * Shown ONLY while the bonus category is Special Offers, matched by SLUG and
 * never by display name — an operator may rename that category at any time, and
 * a check on the string "Special Offers" would silently stop matching the row it
 * is about. The backend uses the same constant
 * (App\Models\SpecialOffer::SPECIAL_OFFERS_SLUG).
 *
 * UNCATEGORISED IS NOT IT. The helper text under the category select says
 * uncategorised offers still appear on the Special Offers page — true, and
 * deliberately not extended to here: the brief ties the checkbox to the category
 * being Special Offers, which is a statement about what the dropdown holds.
 */
const SPECIAL_OFFERS_SLUG = 'special-offers'

const isSpecialOffersCategory = computed((): boolean => {
  const id = props.form.bonus_category_id
  if (id === null) return false

  return (props.bonusCategories ?? []).some((c) => c.id === id && c.slug === SPECIAL_OFFERS_SLUG)
})

/**
 * Keep the pair coherent as the editor moves around the form.
 *
 * The server does this too, and has to — an API client, or a stale tab, can post
 * anything. Doing it here as well means the editor never sees a 422 about a
 * field that is no longer on screen, and never saves a type they cannot see.
 *
 * `flush: 'post'` is not needed: these writes do not depend on the DOM, only on
 * the two values that triggered them.
 */
watch(isSpecialOffersCategory, (isSpecialOffers) => {
  if (!isSpecialOffers) {
    props.form.is_free_spin_offer = false
    props.form.free_spins_type_id = null
  }
})

watch(
  () => props.form.is_free_spin_offer,
  (ticked) => {
    if (!ticked) props.form.free_spins_type_id = null
  },
)

/**
 * What the slug WILL be if the field is left empty — a preview, not the source
 * of truth.
 *
 * The server decides, in App\Models\SpecialOffer::slugBase(), and this mirrors
 * it so an editor can see the address before saving instead of discovering it
 * afterwards. Keep the two in step: casino slug first, hyphens throughout,
 * `%` → percent, `&` → and, a trailing "(Copy)" dropped, and the casino prefix
 * omitted when the title already names it.
 *
 * It cannot show the `-2` a collision would add — only the database knows that
 * — so the note under the field says the final address is confirmed on save.
 */
function previewSlug(title: string, casinoSlug: string): string {
  const base = (title || '')
    .toLowerCase()
    .replace(/%/g, ' percent ')
    .replace(/&/g, ' and ')
    .replace(/\s*\(\s*cop(?:y|ies)\s*\d*\s*\)\s*$/i, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

  if (base === '') return ''

  const prefix = casinoSlug.replace(/^-+|-+$/g, '')

  if (prefix === '' || base === prefix || `-${base}-`.includes(`-${prefix}-`)) return base

  return `${prefix}-${base}`
}

/** The casino currently selected in the form, for the slug prefix and the URL. */
const selectedCasino = computed(() =>
  props.casinos.find((c) => c.id === props.form.casino_id) ?? null,
)

/** What the current title would produce, if the address were rebuilt today. */
const suggestedSlug = computed(() =>
  previewSlug(props.form.title ?? '', selectedCasino.value?.slug ?? ''),
)

/** The slug that will actually be used: what was typed, or the preview. */
const effectiveSlug = computed(() =>
  (props.form.slug ?? '').trim() !== ''
    ? (props.form.slug as string).trim()
    : suggestedSlug.value,
)

/**
 * "Build the link from the title" — the checkbox that replaced a button.
 *
 * CHECKED: the address is the generator's. The field goes read-only and shows
 * what the current title produces, and the form posts an EMPTY slug, which the
 * server rebuilds on save (SpecialOffer::booted()).
 *
 * UNCHECKED: the address is the editor's. Whatever is in the field is stored
 * exactly as typed — underscores included.
 *
 * It was a "From title" button, which could only push in one direction and said
 * nothing about which of the two modes a row was in. The box does, and it is
 * the answer to "I want to write the links myself": uncheck it once and this
 * offer's address stops being derived from anything.
 *
 * STARTS CHECKED only when the stored address is exactly the one the title
 * produces. Opening an offer whose link was set by hand therefore never offers
 * to overwrite it, and never silently does.
 */
const fromTitle = ref(
  props.showSlug === true &&
    (props.form.slug ?? '').trim() !== '' &&
    (props.form.slug as string).trim() === previewSlug(props.form.title ?? '', selectedCasino.value?.slug ?? ''),
)

/**
 * The last address the editor typed, kept while the box is checked.
 *
 * Without it, ticking the box and changing one's mind would hand back an empty
 * field rather than the address that was there a moment ago.
 */
const typedSlug = ref((props.form.slug ?? '').trim())

// Checked at open: post an empty slug from the first save, so editing the TITLE
// alone rebuilds the address, which is the whole point of the box being ticked.
if (fromTitle.value) {
  props.form.slug = null
}

watch(fromTitle, (on) => {
  if (on) {
    const current = (props.form.slug ?? '').trim()
    if (current !== '') typedSlug.value = current
    props.form.slug = null

    return
  }

  // Unticked: hand the editor something to edit — what they had typed before,
  // else the address the title would have produced.
  props.form.slug = typedSlug.value !== '' ? typedSlug.value : suggestedSlug.value
})

/**
 * What the Link input shows and writes.
 *
 * While the box is checked the input is disabled, so the setter cannot fire and
 * the getter simply previews the generator's answer.
 */
const linkField = computed({
  get: (): string => (fromTitle.value ? suggestedSlug.value : (props.form.slug ?? '')),
  set: (value: string): void => {
    typedSlug.value = value
    props.form.slug = value
  },
})

/**
 * Whether the stored address has fallen out of step with the title — the "I
 * renamed this offer and the link still says the old name" case.
 *
 * Surfaced as a hint, never acted on: the address only moves when someone asks
 * it to. The same treatment the casino form gives a renamed casino.
 */
const slugDiffers = computed(
  () =>
    props.showSlug === true &&
    !fromTitle.value &&
    suggestedSlug.value !== '' &&
    (props.form.slug ?? '').trim() !== '' &&
    (props.form.slug as string).trim() !== suggestedSlug.value,
)

/**
 * The full public URL, on one of the sites this offer's casino is attached to.
 *
 * An offer is global master data and appears on every attached domain, so there
 * is no single canonical address — the first attached site is shown as the
 * example, with the count of the others beside it. Falls back to the path alone
 * when the attachments are not loaded.
 */
const previewUrl = computed(() => {
  const sites = selectedCasino.value?.sites ?? []
  const base = sites[0]?.site_url?.replace(/\/+$/, '') ?? ''
  const path = `/special-offers/${effectiveSlug.value || '…'}`

  return { url: base !== '' ? `${base}${path}` : path, others: Math.max(0, sites.length - 1) }
})

const ratingOptions = [0, 1, 2, 3, 4, 5].map((n) => ({ label: String(n), value: n }))
</script>

<template>
  <div class="space-y-6">
    <div class="grid grid-cols-1 gap-6 sm:grid-cols-2">
      <ImageDropzone v-model="form.image_path" label="Image" type="image" />
      <ImageDropzone v-model="form.banner_image" label="Banner Image" type="banner" />
    </div>

    <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div class="space-y-4">
        <div>
          <label class="mb-1 block text-sm font-medium text-gray-700">Casino <span class="text-red-500">*</span></label>
          <Select v-model="form.casino_id" :options="casinos" option-label="name" option-value="id" placeholder="Select a casino" filter fluid />
          <p v-if="errors?.casino_id" class="mt-1 text-xs text-red-600">{{ errors.casino_id }}</p>
        </div>

        <div>
          <label class="mb-1 block text-sm font-medium text-gray-700">Bonus category</label>
          <Select
            v-model="form.bonus_category_id"
            :options="bonusCategories"
            option-label="name"
            option-value="id"
            placeholder="Uncategorised"
            show-clear
            fluid
          />
          <p class="mt-1 text-xs text-gray-400">
            Which section of the Bonus area this offer appears in. Uncategorised offers still show
            on the Special Offers page — they just have no section on the home page.
          </p>
        </div>

        <!--
          FREE SPINS. Rendered only in the Special Offers category, because
          that is the only place the pair means anything — see the script.
          Boxed and tinted so it reads as a section that appeared rather than a
          field that was always there and happens to be empty.
        -->
        <div v-if="isSpecialOffersCategory" class="rounded-lg border border-gray-200 bg-gray-50 p-3">
          <div class="flex items-start gap-2">
            <Checkbox v-model="form.is_free_spin_offer" input-id="is_free_spin_offer" binary />
            <div>
              <label for="is_free_spin_offer" class="text-sm font-medium text-gray-700">Is Free Spin Offer</label>
              <p class="mt-0.5 text-xs text-gray-500">
                Records what this offer gives, so somebody who subscribes from its page can be sent the matching
                promotion. Nothing about this is shown on a public site.
              </p>
            </div>
          </div>

          <div v-if="form.is_free_spin_offer" class="mt-3">
            <label class="mb-1 block text-sm font-medium text-gray-700">
              Free spins type <span class="text-red-500">*</span>
            </label>
            <Select
              v-model="form.free_spins_type_id"
              :options="freeSpinsTypes"
              option-label="name"
              option-value="id"
              placeholder="Select the type"
              fluid
            />
            <p v-if="errors?.free_spins_type_id" class="mt-1 text-xs text-red-600">
              {{ errors.free_spins_type_id }}
            </p>
            <!-- An empty dropdown is a dead end, so it says where to go. -->
            <p v-else-if="(freeSpinsTypes ?? []).length === 0" class="mt-1 text-xs text-amber-700">
              No free spins types exist yet. Add one under <strong>Free Spins Types</strong> first.
            </p>
            <p v-else class="mt-1 text-xs text-gray-400">
              Which spins this offer gives. A promotion template can be aimed at this type.
            </p>
          </div>
        </div>

        <div>
          <label class="mb-1 block text-sm font-medium text-gray-700">Title <span class="text-red-500">*</span></label>
          <InputText v-model="form.title" fluid />
          <p class="mt-1 text-xs text-gray-400">
            What a visitor reads, on the card and on the offer page.
          </p>
          <p v-if="errors?.title" class="mt-1 text-xs text-red-600">{{ errors.title }}</p>
        </div>

        <!-- INTERNAL. Deliberately placed under the title, so the field a
             visitor sees is the one an editor fills in first and this reads as
             what it is: a label for this screen. -->
        <div>
          <label class="mb-1 block text-sm font-medium text-gray-700">Name <span class="text-gray-400">(admin only)</span></label>
          <InputText v-model="form.name" fluid placeholder="e.g. BitStarz — Q1 registration spins" />
          <p class="mt-1 text-xs text-gray-400">
            Your own label for finding this offer in the list. <strong>Never shown on any site</strong>
            and never sent to one — leave it empty and the list falls back to the title.
          </p>
          <p v-if="errors?.name" class="mt-1 text-xs text-red-600">{{ errors.name }}</p>
        </div>

        <!-- The public address.
             It is minted once from the casino and the title, and then STANDS
             STILL: renaming the offer does not move it. It moves only when
             someone changes it here — typed by hand, or handed back to the
             generator with the checkbox — and either way a 301 is written from
             the old path on every site the offer appears on. -->
        <div v-if="showSlug">
          <label class="mb-1 block text-sm font-medium text-gray-700">Link</label>
          <InputText
            v-model="linkField"
            :disabled="fromTitle"
            fluid
            placeholder="type the address, e.g. bitstarz_casino_best"
            :class="fromTitle ? 'opacity-70' : ''"
          />
          <!-- The MODE, under the field it governs: ticked, the generator owns
               the address and the field is read-only; unticked, the editor
               owns it and it is saved exactly as typed. -->
          <label class="mt-2 flex items-start gap-2 text-xs text-gray-600">
            <Checkbox v-model="fromTitle" binary />
            <span>
              <strong>Build the link from the title.</strong>
              Untick to write it yourself — what you type is saved exactly as typed,
              underscores included.
            </span>
          </label>
          <!-- The full address, not just the path: this is the string an
               operator copies, and the one they check against what Search
               Console reports. -->
          <p class="mt-1 text-xs text-gray-500">
            <span class="font-mono break-all text-gray-700">{{ previewUrl.url }}</span>
            <span v-if="previewUrl.others > 0" class="text-gray-400">
              (and {{ previewUrl.others }} more site{{ previewUrl.others > 1 ? 's' : '' }})
            </span>
          </p>
          <p v-if="fromTitle" class="mt-1 text-xs text-gray-500">
            The address follows the title while this is ticked —
            <span class="font-mono">casino-slug-offer-title</span>. It is rebuilt on save, so
            changing the title here changes the link, and a 301 is written from the old one.
          </p>
          <p v-else class="mt-1 text-xs text-gray-500">
            Lowercase letters, numbers, hyphens and underscores.
            <strong>Renaming the offer does not change it</strong>, and changing it here saves a 301
            from the old address on every site this offer appears on.
          </p>
          <!-- Shown only when the stored address and the title have drifted
               apart, which after a rename is the NORMAL state — so it reads as
               an explanation and an offer, not as an error. -->
          <p v-if="slugDiffers" class="mt-1 text-xs text-amber-700">
            The title suggests <code class="font-mono">{{ suggestedSlug }}</code>, and the link is
            <code class="font-mono">{{ (form.slug || '').trim() || '…' }}</code>. That is fine — the
            address does not follow a rename. Tick <strong>Build the link from the title</strong> to
            move it on purpose; a 301 is written from the old path either way, so shared links keep
            working.
          </p>
          <p v-if="errors?.slug" class="mt-1 text-xs text-red-600">{{ errors.slug }}</p>
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium text-gray-700">Bonuses</label>
          <InputText v-model="form.bonuses" fluid placeholder="e.g. 100 Free Spins On Registration" />
        </div>
      </div>

      <div class="space-y-4">
        <div>
          <label class="mb-1 block text-sm font-medium text-gray-700">Rating</label>
          <Select v-model="form.rating" :options="ratingOptions" option-label="label" option-value="value" fluid />
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium text-gray-700">Link</label>
          <InputText v-model="form.affiliate_url" fluid placeholder="https://…" />
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium text-gray-700">Order</label>
          <InputNumber v-model="form.sort_order" :min="0" :use-grouping="false" input-class="w-full" fluid />
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium text-gray-700">Visibility</label>
          <div class="flex items-center gap-3">
            <ToggleSwitch v-model="form.active" />
            <span class="text-sm text-gray-600">{{ form.active ? 'On' : 'Off' }}</span>
          </div>
        </div>
      </div>
    </div>

    <div>
      <label class="mb-1 block text-sm font-medium text-gray-700">Description</label>
      <RichTextEditor v-model="form.description" />
    </div>
  </div>

  <!-- Bonus terms. These are what a player needs before depositing, and what an
       affiliate site is expected to state plainly rather than leave buried in
       the operator's T&Cs. Everything is optional. -->
  <div class="mt-6 rounded-xl border border-gray-200 bg-white p-4">
    <h3 class="text-sm font-semibold text-gray-800">Bonus terms</h3>
    <p class="mt-0.5 text-xs text-gray-500">
      Shown as labelled figures beside the offer. Leave anything you have not confirmed blank —
      blank fields are not rendered.
    </p>

    <div class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div>
        <label class="mb-1 block text-xs font-medium text-gray-600">Wagering requirement</label>
        <InputText v-model="form.wagering_requirement" fluid placeholder="35x (D+B)" />
        <p v-if="errors?.wagering_requirement" class="mt-1 text-xs text-red-600">{{ errors.wagering_requirement }}</p>
      </div>
      <div>
        <label class="mb-1 block text-xs font-medium text-gray-600">Bonus code</label>
        <InputText v-model="form.bonus_code" fluid placeholder="Leave empty if none" />
      </div>
      <!-- Text, not numbers: these run in EUR, USD and crypto, and operators
           state ranges. A number field would drop the currency. -->
      <div>
        <label class="mb-1 block text-xs font-medium text-gray-600">Minimum deposit</label>
        <InputText v-model="form.min_deposit" fluid placeholder="€20" />
      </div>
      <div>
        <label class="mb-1 block text-xs font-medium text-gray-600">Maximum cashout</label>
        <InputText v-model="form.max_cashout" fluid placeholder="€5,000" />
      </div>
      <div>
        <label class="mb-1 block text-xs font-medium text-gray-600">Expires on</label>
        <!-- Native date input rather than PrimeVue's DatePicker: it yields a
             YYYY-MM-DD string, which is exactly what the API stores and returns.
             The DatePicker works in Date objects and would need converting in
             both directions for no gain. -->
        <InputText v-model="form.expires_at" type="date" fluid />
        <p class="mt-1 text-xs text-amber-700">
          After this date the offer disappears from every listing and stops showing a claim button.
        </p>
        <p v-if="errors?.expires_at" class="mt-1 text-xs text-red-600">{{ errors.expires_at }}</p>
      </div>
      <div>
        <label class="mb-1 block text-xs font-medium text-gray-600">Full terms URL</label>
        <InputText v-model="form.terms_url" fluid placeholder="https://operator.com/terms" />
        <p class="mt-1 text-xs text-gray-400">Linked beside the offer, never as fine print.</p>
        <p v-if="errors?.terms_url" class="mt-1 text-xs text-red-600">{{ errors.terms_url }}</p>
      </div>
    </div>

    <!-- SEO — same block as the casino form's. -->
    <fieldset class="space-y-4 border-t border-gray-100 pt-4">
      <legend class="text-xs font-semibold uppercase tracking-wide text-gray-400">SEO</legend>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label class="mb-1 block text-sm font-medium text-gray-700">Meta Title</label>
          <InputText v-model="form.meta_title" maxlength="255" fluid />
          <p v-if="errors?.meta_title" class="mt-1 text-xs text-red-600">{{ errors.meta_title }}</p>
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium text-gray-700">Meta Description</label>
          <InputText v-model="form.meta_description" maxlength="500" fluid />
          <p v-if="errors?.meta_description" class="mt-1 text-xs text-red-600">{{ errors.meta_description }}</p>
        </div>
      </div>
      <div class="flex items-center justify-between gap-3">
        <div>
          <label class="text-sm text-gray-700">Keep out of search results</label>
          <p class="text-xs text-gray-400">Sets noindex and leaves the offer out of the sitemap, on every site. The page stays reachable by direct link.</p>
        </div>
        <ToggleSwitch v-model="form.noindex" />
      </div>
    </fieldset>
  </div>

</template>
