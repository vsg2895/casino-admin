<script setup lang="ts">
import * as bonusApi from '@/api/bonusCategories'
import * as freeSpinsApi from '@/api/freeSpinsTypes'
import type { BonusCategory } from '@shared/types/bonusCategory'
import type { FreeSpinsType } from '@shared/types/freeSpinsType'
import { reactive, ref, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Button from 'primevue/button'
import { useToast } from 'primevue/usetoast'
import axios from 'axios'
import SpecialOfferFormFields from '@/components/SpecialOfferFormFields.vue'
import SiteContentPanel from '@/components/SiteContentPanel.vue'
import type { SpecialOfferFormModel } from '@/components/SpecialOfferFormFields.vue'
import * as offersApi from '@/api/specialOffers'
import { useSpecialOffersStore } from '@/stores/specialOffersStore'
import { useCasinosStore } from '@/stores/casinosStore'
import type { ErrorResponse } from '@shared/types/api'

const bonusCategories = ref<BonusCategory[]>([])
const freeSpinsTypes = ref<FreeSpinsType[]>([])

const route = useRoute()
const router = useRouter()
const toast = useToast()
const store = useSpecialOffersStore()
const casinosStore = useCasinosStore()

const offerId = Number(route.params.id)

// Whose content is edited: null = Default (the offer's own fields, every
// other site's fallback), else a site slug, kept in ?site=.
const contentSite = ref<string | null>(typeof route.query.site === 'string' ? route.query.site : null)
watch(contentSite, (slug) => {
  const query = { ...route.query }
  if (slug === null) delete query.site
  else query.site = slug
  void router.replace({ query })
})
const loaded = ref(false)
const saving = ref(false)
const errors = ref<Record<string, string>>({})
const formError = ref<string | null>(null)

const form = reactive<SpecialOfferFormModel>({
  casino_id: null,
  bonus_category_id: null, title: '', name: null, slug: null, image_path: null, banner_image: null, bonuses: null,
  wagering_requirement: null, min_deposit: null, max_cashout: null,
  bonus_code: null, expires_at: null, terms_url: null, noindex: false,
  meta_title: null, meta_description: null,
  affiliate_url: null, description: null, rating: 0, sort_order: 0, active: true,
  is_free_spin_offer: false, free_spins_type_id: null,
})

onMounted(async () => {
  // Three independent reads: the bonus types for the section picker, the
  // casino list for the owner picker, and the offer itself. None of them needs
  // another's answer, so they go out together rather than in a chain.
  //
  // The bonus types are assigned INSIDE their own leg, not from the destructured
  // result. The picker used to be filled by the first statement in this hook, so
  // it survived a failure of either of the other two; assigning it after the
  // `Promise.all` would have emptied it whenever an unrelated request failed,
  // because a rejected `Promise.all` never reaches the line after it.
  const [, , , { data: offer }] = await Promise.all([
    bonusApi
      .listBonusCategories()
      .then((rows) => { bonusCategories.value = rows })
      .catch(() => { bonusCategories.value = [] }),
    // Assigned inside its own leg for the same reason the bonus types are: a
    // rejected Promise.all never reaches the line after it, so a failure of an
    // unrelated request would empty this list.
    freeSpinsApi
      .listFreeSpinsTypes()
      .then((rows) => { freeSpinsTypes.value = rows })
      .catch(() => { freeSpinsTypes.value = [] }),
    casinosStore.fetchCasinos({ per_page: 100 }),
    offersApi.getSpecialOffer(offerId),
  ])
  Object.assign(form, {
    casino_id: offer.casino_id,
    // Was missing, and it was not only a display bug: save() spreads the whole
    // form, so a reload followed by editing ANY field posted
    // bonus_category_id: null and silently detached the offer from its Bonus
    // section. Every field in `form` must be hydrated here.
    bonus_category_id: offer.bonus_category_id,
    title: offer.title,
    // Admin-only, and absent from a public payload by design.
    name: offer.name ?? null,
    // The public address. Hydrated like every other field — see the note above:
    // save() spreads the whole form, so a field left out is posted as empty.
    slug: offer.slug,
    image_path: offer.image_path,
    banner_image: offer.banner_image, bonuses: offer.bonuses, affiliate_url: offer.affiliate_url,
    wagering_requirement: offer.terms?.wagering_requirement ?? null,
    min_deposit: offer.terms?.min_deposit ?? null,
    max_cashout: offer.terms?.max_cashout ?? null,
    bonus_code: offer.terms?.bonus_code ?? null,
    expires_at: offer.terms?.expires_at ?? null,
    terms_url: offer.terms?.terms_url ?? null,
    // The admin payload carries the flag as `is_indexable`, its inverse.
    noindex: offer.is_indexable === false,
    meta_title: offer.meta_title ?? null,
    meta_description: offer.meta_description ?? null,
    description: offer.description, rating: offer.rating, sort_order: offer.sort_order, active: offer.active,
    /*
     * Hydrated like every other field — see the note above: save() spreads the
     * whole form, so a field left out is posted as empty and would silently
     * clear the pair on the first unrelated edit.
     *
     * The API sends these only on an admin payload (they are gated on the
     * loaded relation), so the `??` fallbacks are what a public-shaped response
     * would leave — and false/null is the correct reading of "no free spins".
     */
    is_free_spin_offer: offer.is_free_spin_offer ?? false,
    free_spins_type_id: offer.free_spins_type_id ?? null,
  })
  loaded.value = true
})

async function save(): Promise<void> {
  errors.value = {}
  formError.value = null
  saving.value = true
  try {
    const res = await offersApi.updateSpecialOffer(offerId, { ...form, casino_id: form.casino_id as number })
    store.upsert(res.data)
    toast.add({ severity: 'success', summary: 'Saved', detail: 'Special offer updated.', life: 3000 })
  } catch (e: unknown) {
    if (axios.isAxiosError(e) && e.response?.status === 422) {
      const data = e.response.data as ErrorResponse
      formError.value = data.message
      for (const [field, messages] of Object.entries(data.errors ?? {})) errors.value[field] = messages[0] ?? ''
    } else {
      formError.value = 'Failed to update special offer.'
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div v-if="loaded" class="space-y-4">
    <div class="flex items-center justify-between">
      <Button label="Cancel" icon="pi pi-arrow-left" text severity="secondary" @click="router.push({ name: 'special-offers' })" />
      <h2 class="text-lg font-semibold text-gray-900">Edit Offer</h2>
      <!-- Default content only; a site's own content saves from its panel. -->
      <Button v-if="contentSite === null" label="Update" icon="pi pi-check" :loading="saving" @click="save" />
      <span v-else class="w-[86px]" aria-hidden="true" />
    </div>

    <div v-if="formError" class="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{{ formError }}</div>

    <SiteContentPanel v-model:site="contentSite" entity="offer" :entity-id="offerId" />

    <div v-if="contentSite === null" class="rounded-xl border border-gray-100 bg-white p-6 shadow-sm">
      <SpecialOfferFormFields :form="form" :casinos="casinosStore.casinos" :bonus-categories="bonusCategories" :free-spins-types="freeSpinsTypes" :errors="errors" show-slug />
    </div>
  </div>
</template>
