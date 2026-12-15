<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import Button from 'primevue/button'
import Popover from 'primevue/popover'
import { useToast } from 'primevue/usetoast'
import { useSpecialOffersStore } from '@/stores/specialOffersStore'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import { useSitesStore } from '@/stores/sitesStore'
import { STORAGE_BASE_URL } from '@/config/urls'
import * as offersApi from '@/api/specialOffers'
import RecordCount from '@/components/RecordCount.vue'
import { casinoOptionsFromOffers } from '@/utils/casinoOptions'
import type { SpecialOffer } from '@shared/types/specialOffer'
import type { CasinoSiteRow } from '@shared/types/casino'

const router = useRouter()
const toast = useToast()
const store = useSpecialOffersStore()
const sitesStore = useSitesStore()

// "Missing custom content for site": offers the chosen site publishes (through
// their casino) with no description/meta of its own yet. Filtered server-side.
const missingSiteId = ref<number | null>(null)
const missingSiteOptions = computed(() => [
  { label: 'Any content', value: null },
  ...sitesStore.sites
    .filter((s) => s.active && !s.is_default_content_site)
    .map((s) => ({ label: `Missing custom content for ${s.name}`, value: s.id })),
])
const missingParams = computed(() => (missingSiteId.value === null ? {} : { missing_for_site: missingSiteId.value }))
watch(missingSiteId, () => {
  void store.fetchOffers(missingParams.value)
  void refreshCount()
})

const search = ref('')
// Null = every casino. Options come from the loaded offers themselves, so the
// list only names casinos that have at least one offer, and needs no request.
const casinoId = ref<number | null>(null)
const casinoOptions = computed(() => casinoOptionsFromOffers(store.offers))
// The search box matches the offer's internal NAME, its public title, or its
// casino's name — so typing "bitstarz" finds every BitStarz offer whatever the
// offer is called, and an editor's own label finds the row they gave it to.
const filtered = computed(() => {
  const term = search.value.trim().toLowerCase()
  return store.offers.filter(
    (o) =>
      (casinoId.value === null || o.casino_id === casinoId.value) &&
      (term === '' ||
        o.title.toLowerCase().includes(term) ||
        (o.name ?? '').toLowerCase().includes(term) ||
        (o.casino?.name ?? '').toLowerCase().includes(term)),
  )
})

const storageBase = STORAGE_BASE_URL
function img(path: string | null): string | null {
  if (!path) return null
  return /^https?:\/\//.test(path) ? path : `${storageBase}/storage/${path}`
}

const deleting = ref<SpecialOffer | null>(null)
const deleteLoading = ref(false)
async function confirmDelete(): Promise<void> {
  if (!deleting.value) return
  deleteLoading.value = true
  try {
    await offersApi.deleteSpecialOffer(deleting.value.id)
    store.remove(deleting.value.id)
    void refreshCount()
    toast.add({ severity: 'success', summary: 'Deleted', detail: 'Special offer deleted.', life: 2500 })
    deleting.value = null
  } finally {
    deleteLoading.value = false
  }
}

// ── Copy public single-page link ───────────────────────────────────────────────
// An offer's casino can be attached to several sites; each site exposes the offer
// at https://{site domain}/special-offers/{slug}. One site → copy directly;
// many → open a per-site picker; none → the button is disabled.
const linkPopover = ref<{ toggle: (e: Event) => void; hide: () => void } | null>(null)
const popoverOffer = ref<SpecialOffer | null>(null)

// Worked out once per offers load, not on every render: the template reads it
// three times per card (disabled state, tooltip, picker).
const activeSitesByOffer = computed(
  () => new Map(store.offers.map((o) => [o.id, o.casino?.sites?.filter((s) => s.active) ?? []])),
)

function offerSites(offer: SpecialOffer): CasinoSiteRow[] {
  return activeSitesByOffer.value.get(offer.id) ?? offer.casino?.sites?.filter((s) => s.active) ?? []
}

function offerUrl(offer: SpecialOffer, site: CasinoSiteRow): string {
  // `site_url` is the site's Next.js origin FOR THIS ENVIRONMENT — localhost
  // while developing, the real domain in production. The backend derives it
  // from the site's revalidation URL; see Site::adminLinkBaseUrl(). It is
  // deliberately not the origin used in email, which is always the live domain.
  return `${site.site_url}/special-offers/${offer.slug}`
}

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    toast.add({ severity: 'success', summary: 'Link copied', detail: text, life: 2500 })
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not copy to clipboard.', life: 3000 })
  }
}

function copyLink(offer: SpecialOffer, event: Event): void {
  const sites = offerSites(offer)
  if (sites.length === 0) return
  if (sites.length === 1) {
    void copyText(offerUrl(offer, sites[0]))
    return
  }
  popoverOffer.value = offer
  linkPopover.value?.toggle(event)
}

function copyFromPopover(site: CasinoSiteRow): void {
  if (!popoverOffer.value) return
  void copyText(offerUrl(popoverOffer.value, site))
  linkPopover.value?.hide()
}

async function duplicate(offer: SpecialOffer): Promise<void> {
  try {
    const res = await offersApi.duplicateSpecialOffer(offer.id)
    store.upsert(res.data)
    void refreshCount()
    toast.add({ severity: 'success', summary: 'Duplicated', detail: `${res.data.title} created.`, life: 2500 })
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to duplicate.', life: 4000 })
  }
}

// ── Record counter ────────────────────────────────────────────────────────────
// Total from the dedicated COUNT endpoint — never derived from the listing
// response, so the listing query keeps its eager loads without also paying to
// count. Refreshed after any mutation so the badge tracks create/delete.
const recordTotal = ref<number | null>(null)

async function refreshCount(): Promise<void> {
  try {
    recordTotal.value = await offersApi.countSpecialOffers(missingParams.value)
  } catch {
    recordTotal.value = null
  }
}

// The search and the casino filter work on the already-loaded list in the browser, so while a
// term is active the exact number of matches is known locally — asking the
// server to re-count would be a round-trip for a figure we already have. The
// label changes with it, so "12" is never mistaken for the catalogue total.
const isSearching = computed(() => search.value.trim() !== '' || casinoId.value !== null || missingSiteId.value !== null)
const countLabel = computed(() => (isSearching.value ? 'Matching Special Offers' : 'Total Special Offers'))
const countTotal = computed(() => (isSearching.value ? filtered.value.length : recordTotal.value))

onMounted(() => {
  store.fetchOffers()
  refreshCount()
  void sitesStore.fetchSites()
})
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-3">
        <h2 class="text-xl font-semibold text-indigo-500">Special Offers</h2>
        <RecordCount :label="countLabel" :total="countTotal" :loading="store.loading" />
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Select
          v-model="casinoId"
          :options="casinoOptions"
          option-label="label"
          option-value="value"
          filter
          filter-placeholder="Find a casino"
          placeholder="All casinos"
          class="w-56"
          aria-label="Filter by casino"
        />
        <Select
          v-model="missingSiteId"
          :options="missingSiteOptions"
          option-label="label"
          option-value="value"
          filter
          placeholder="Any content"
          class="w-64"
          aria-label="Missing custom content for site"
        />
        <InputText v-model="search" placeholder="Search by offer or casino name" class="w-64" />
        <Button label="Create" icon="pi pi-plus" @click="router.push({ name: 'special-offers-create' })" />
      </div>
    </div>

    <div v-if="store.loading" class="py-12 text-center text-sm text-gray-400">Loading…</div>
    <div v-else-if="filtered.length === 0" class="py-12 text-center text-sm text-gray-400">
      {{ isSearching ? 'No special offers match these filters.' : 'No special offers yet.' }}
    </div>

    <div v-else class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      <div v-for="offer in filtered" :key="offer.id" class="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <!-- NO object-fit on the banner, deliberately. `h-full w-full` already
             stretches it to the 16:9 box, so the browser's default applies and
             the whole banner is shown edge to edge. `object-cover` used to trim
             whatever did not match that ratio, which hid the parts of an
             uploaded banner an editor is here to check. Matches the public
             site's offer cards. -->
        <div class="aspect-video bg-gray-100">
          <img v-if="img(offer.banner_image) || img(offer.image_path)" :src="img(offer.banner_image) ?? img(offer.image_path) ?? ''" alt="" class="h-full w-full" />
        </div>
        <div class="space-y-2 p-3">
          <!-- The INTERNAL name leads when there is one; the public title sits
               under it in grey, because an editor still has to see what a
               visitor reads. With no name there is one line, exactly as
               before. -->
          <p class="truncate font-semibold text-gray-900">{{ offer.name || offer.title }}</p>
          <p v-if="offer.name" class="truncate text-xs text-gray-500" :title="offer.title">
            <span class="text-gray-400">Title:</span> {{ offer.title }}
          </p>
          <p class="text-xs text-gray-500">Rating: {{ '★'.repeat(offer.rating) }}{{ '☆'.repeat(5 - offer.rating) }}</p>
          <div class="flex items-center gap-1 pt-1">
            <Button icon="pi pi-pencil" size="small" text severity="secondary" v-tooltip="'Edit'" @click="router.push({ name: 'special-offers-edit', params: { id: offer.id } })" />
            <Button icon="pi pi-trash" size="small" text severity="danger" v-tooltip="'Delete'" @click="deleting = offer" />
            <Button icon="pi pi-copy" size="small" text severity="secondary" v-tooltip="'Duplicate'" @click="duplicate(offer)" />
            <Button
              icon="pi pi-link"
              size="small"
              text
              severity="secondary"
              :disabled="offerSites(offer).length === 0"
              v-tooltip="offerSites(offer).length === 0 ? 'Not attached to any site' : 'Copy public link'"
              @click="copyLink(offer, $event)"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- Per-site public-link picker (shown when an offer's casino is on multiple sites) -->
    <Popover ref="linkPopover">
      <div v-if="popoverOffer" class="w-72">
        <p class="px-1 pb-2 text-xs font-semibold text-gray-500">Copy public link for…</p>
        <button
          v-for="site in offerSites(popoverOffer)"
          :key="site.site_id"
          type="button"
          class="flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left hover:bg-gray-100"
          @click="copyFromPopover(site)"
        >
          <span class="min-w-0">
            <span class="block truncate text-sm font-medium text-gray-800">{{ site.site_name }}</span>
            <span class="block truncate text-xs text-gray-400">{{ offerUrl(popoverOffer, site) }}</span>
          </span>
          <i class="pi pi-copy text-gray-400" />
        </button>
      </div>
    </Popover>

    <ConfirmDeleteDialog
      :visible="deleting !== null"
      header="Delete Special Offer"
      :loading="deleteLoading"
      @update:visible="deleting = null"
      @confirm="confirmDelete"
    >
      Delete <strong>{{ deleting?.name || deleting?.title }}</strong>?
    </ConfirmDeleteDialog>
  </div>
</template>
