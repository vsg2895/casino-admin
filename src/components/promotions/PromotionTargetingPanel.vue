<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import Checkbox from 'primevue/checkbox'
import MultiSelect from 'primevue/multiselect'
import Select from 'primevue/select'
import Message from 'primevue/message'
import Tag from 'primevue/tag'
import { listCountries } from '@/api/countries'
import { listFreeSpinsTypes } from '@/api/freeSpinsTypes'
import type { Country } from '@shared/types/country'
import type { FreeSpinsType } from '@shared/types/freeSpinsType'
import type { PromotionTargetingPayload } from '@shared/types/promotionTargeting'

/**
 * WHO a promotion campaign is aimed at — one panel, both sections.
 *
 * Bonus templates and the post-verification promotion are two unrelated
 * editors, and ONE selector picks between the campaigns they produce. So the
 * two must offer the same choices in the same words, or an operator would learn
 * one screen and be surprised by the other.
 *
 * ── WHAT IT ENFORCES, AND WHAT IT ONLY SUGGESTS ────────────────────────────
 *
 * The API is what enforces the two exclusive pairs — Default country XOR a
 * country list, one free-spin type XOR all of them. This panel mirrors those
 * rules so the editor never submits a state the API has to refuse: switching
 * Default on empties the picker, and switching free spins off clears the type.
 *
 * It does NOT hide the consequences. The explanation under each control says
 * which TIER the choice lands in, because "why did this campaign not send" is
 * the question this screen exists to pre-empt.
 *
 * ── THE TIERS, IN THE ORDER THE SELECTOR READS THEM ────────────────────────
 *
 *   1. the person's exact country
 *   2. Europe, when their country is European
 *   3. Worldwide — any known country
 *   4. the Default campaigns
 *
 * `Europe` and `Worldwide` are ordinary rows of the Countries grid that are not
 * places. Picking Worldwide is how "this casino is available everywhere" is
 * said; a campaign written for Germany still wins a German reader, because a
 * wildcard is broader rather than stronger.
 */
const props = defineProps<{
  /** The campaign's targeting fields. Mutated in place, like the offer form. */
  form: PromotionTargetingPayload
  /** Field errors from the API, keyed as the payload is. */
  errors?: Record<string, string>
  /**
   * Another campaign in the same section, with the same delay and scope, whose
   * targeting is identical to this one's. Shown as a warning — the selector
   * resolves the tie by lowest id, so one of the two silently does nothing.
   */
  overlapsWith?: string | null
}>()

const countries = ref<Country[]>([])
const freeSpinsTypes = ref<FreeSpinsType[]>([])
const loading = ref(true)

/** The two rows that are TIERS rather than places — see the component docblock. */
const EUROPE_SLUG = 'europe'
const WORLDWIDE_SLUG = 'worldwide'

/**
 * The picker's options, with the two pseudo-rows pulled to the top.
 *
 * They are what an operator reaches for most — "everywhere" and "the EU" — and
 * they behave differently from the rest, so burying them alphabetically among
 * a hundred countries would be the wrong shape twice over.
 */
const countryOptions = computed(() => {
  const special = countries.value.filter((c) => c.slug === WORLDWIDE_SLUG || c.slug === EUROPE_SLUG)
  const rest = countries.value.filter((c) => c.slug !== WORLDWIDE_SLUG && c.slug !== EUROPE_SLUG)

  return [...special, ...rest]
})

const picked = computed(() =>
  countries.value.filter((c) => (props.form.country_ids ?? []).includes(c.id)),
)

const picksWorldwide = computed(() => picked.value.some((c) => c.slug === WORLDWIDE_SLUG))
const picksEurope = computed(() => picked.value.some((c) => c.slug === EUROPE_SLUG))

/**
 * Switching Default ON clears the picker.
 *
 * The API clears the pivot too — it has to, or a sequence of individually valid
 * saves could park a campaign in the state the validator refuses. Doing it here
 * as well means the operator sees the list empty as they switch, rather than
 * discovering it on reload.
 */
function onDefaultCountryChange(value: boolean): void {
  props.form.default_country = value

  if (value) props.form.country_ids = []
}

/** Switching free spins OFF clears the type, for the same reason. */
function onFreeSpinChange(value: boolean): void {
  props.form.for_free_spin_offer = value

  if (!value) {
    props.form.all_free_spins_types = false
    props.form.free_spins_type_id = null
  }
}

/** "All types" and "one type" are the two halves of one choice. */
function onAllTypesChange(value: boolean): void {
  props.form.all_free_spins_types = value

  if (value) props.form.free_spins_type_id = null
}

onMounted(async () => {
  // Neither list is needed by the other, and neither failing should take the
  // panel down: an empty picker says where to go, which beats a blank form.
  const [countryRes, typeRes] = await Promise.all([
    listCountries().then((r) => r.data).catch(() => []),
    listFreeSpinsTypes().catch(() => []),
  ])

  countries.value = countryRes
  freeSpinsTypes.value = typeRes
  loading.value = false
})
</script>

<template>
  <div class="space-y-4">
    <div>
      <h3 class="text-sm font-semibold text-gray-900">Who this campaign is for</h3>
      <p class="mt-0.5 text-xs text-gray-500">
        The country decides first, then the free spins. A campaign written for one country always beats a
        broader one for a reader in that country.
      </p>
    </div>

    <!-- The overlap warning. Not an error: both campaigns are valid, and the
         selector is deterministic — it is that one of them silently never
         sends, which nothing else on the screen would reveal. -->
    <Message v-if="overlapsWith" severity="warn" :closable="false">
      <strong>{{ overlapsWith }}</strong> is aimed at exactly the same people, with the same delay. Only one of the
      two will ever send — the older one wins. Change the countries, the free spins or the delay on one of them.
    </Message>

    <!-- ── COUNTRY ─────────────────────────────────────────────────────── -->
    <div class="rounded-lg border border-gray-200 bg-gray-50 p-3">
      <div class="flex items-start gap-2">
        <Checkbox
          :model-value="form.default_country"
          input-id="default_country"
          binary
          @update:model-value="onDefaultCountryChange"
        />
        <div>
          <label for="default_country" class="text-sm font-medium text-gray-700">Default country</label>
          <p class="mt-0.5 text-xs text-gray-500">
            The fallback: this campaign reaches anybody no country-specific campaign claims first — including people
            whose country we never learned.
          </p>
        </div>
      </div>

      <div v-if="!form.default_country" class="mt-3">
        <label class="mb-1 block text-sm font-medium text-gray-700">
          Countries <span class="text-red-500">*</span>
        </label>
        <MultiSelect
          v-model="form.country_ids"
          :options="countryOptions"
          option-label="name"
          option-value="id"
          :loading="loading"
          display="chip"
          filter
          placeholder="Pick the countries this campaign is for"
          class="w-full"
        >
          <template #option="{ option }: { option: Country }">
            <div class="flex items-center gap-2">
              <span>{{ option.name }}</span>
              <!-- The two rows that are not places, labelled as such in the
                   list itself — an operator should not have to know. -->
              <Tag
                v-if="option.slug === WORLDWIDE_SLUG"
                severity="info"
                value="any country"
                class="text-[10px]"
              />
              <Tag
                v-else-if="option.slug === EUROPE_SLUG"
                severity="info"
                value="all of Europe"
                class="text-[10px]"
              />
            </div>
          </template>
        </MultiSelect>

        <p v-if="errors?.country_ids" class="mt-1 text-xs text-red-600">{{ errors.country_ids }}</p>

        <p v-if="picksWorldwide" class="mt-1 text-xs text-gray-500">
          <strong>Worldwide</strong> reaches every reader whose country is known. A campaign naming their country
          exactly — or Europe, if they are in Europe — still wins them.
        </p>
        <p v-else-if="picksEurope" class="mt-1 text-xs text-gray-500">
          <strong>Europe</strong> reaches every European reader. A campaign naming their country exactly still wins
          them.
        </p>
        <p v-else class="mt-1 text-xs text-gray-400">
          Readers in these countries, before any broader campaign gets them.
        </p>
      </div>

      <p v-if="errors?.default_country" class="mt-1 text-xs text-red-600">{{ errors.default_country }}</p>
    </div>

    <!-- ── FREE SPINS ──────────────────────────────────────────────────── -->
    <div class="rounded-lg border border-gray-200 bg-gray-50 p-3">
      <div class="flex items-start gap-2">
        <Checkbox
          :model-value="form.for_free_spin_offer"
          input-id="for_free_spin_offer"
          binary
          @update:model-value="onFreeSpinChange"
        />
        <div>
          <label for="for_free_spin_offer" class="text-sm font-medium text-gray-700">
            For people who signed up through a free spin offer
          </label>
          <!--
            THIS SAID THE OPPOSITE OF WHAT THE CODE DOES, until 2026-12-30. It
            read: "Off means the opposite, not 'either': this campaign then
            reaches only people who did NOT sign up through one."

            `TargetsPromotionRecipients::matchesFreeSpinsType()` says otherwise,
            in as many words — with the flag off it returns true before looking
            at the reader at all, and its own comment calls that branch "the
            fallback for everybody, including people with a signup". What an
            unticked campaign really is, is the LEAST specific one: rank 2 in
            freeSpinRank(), so it is admissible for everyone and is chosen only
            when nothing more specific in the same country tier claims them.

            The old wording turned that into "this campaign excludes free-spin
            signups", which would make an operator write a second campaign to
            cover people the first already covered.
          -->
          <p class="mt-0.5 text-xs text-gray-500">
            <strong>On:</strong> only they are reached — somebody who subscribed from an ordinary
            page is not.
            <strong>Off:</strong> everybody is reached, free-spin signups included — but a
            free-spin campaign for the same countries takes those readers first.
          </p>
        </div>
      </div>

      <div v-if="form.for_free_spin_offer" class="mt-3 space-y-3">
        <div class="flex items-start gap-2">
          <Checkbox
            :model-value="form.all_free_spins_types"
            input-id="all_free_spins_types"
            binary
            @update:model-value="onAllTypesChange"
          />
          <label for="all_free_spins_types" class="text-sm text-gray-700">
            All free spins types
            <span class="block text-xs text-gray-500">
              <strong>On:</strong> any kind of spins qualifies.
              <strong>Off:</strong> choose one below — only the people who signed up through that
              kind are reached. Either way, a campaign naming one kind exactly takes those
              readers from an all-kinds one.
            </span>
          </label>
        </div>

        <div v-if="!form.all_free_spins_types">
          <label class="mb-1 block text-sm font-medium text-gray-700">
            Free spins type <span class="text-red-500">*</span>
          </label>
          <Select
            v-model="form.free_spins_type_id"
            :options="freeSpinsTypes"
            option-label="name"
            option-value="id"
            :loading="loading"
            placeholder="Which spins"
            class="w-full"
          />
          <p v-if="errors?.free_spins_type_id" class="mt-1 text-xs text-red-600">
            {{ errors.free_spins_type_id }}
          </p>
          <p v-else-if="!loading && freeSpinsTypes.length === 0" class="mt-1 text-xs text-amber-700">
            No free spins types exist yet. Add one under <strong>Free Spins Types</strong> first.
          </p>
        </div>
      </div>
    </div>
  </div>
</template>
