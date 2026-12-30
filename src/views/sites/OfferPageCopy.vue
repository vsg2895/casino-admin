<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import * as copyApi from '@/api/offerPageCopy'
import * as sitesApi from '@/api/sites'
import type { OfferPageCopy } from '@shared/types/offerPageCopy'
import type { Site } from '@shared/types/site'

/**
 * Every editable string on this site's special-offer pages.
 *
 * TWO LEVELS. The picker at the top chooses the scope: the site's own wording,
 * or one casino's wording on this site. A casino inherits every field it does
 * not set, so BitStarz can carry its own claim steps while reading the site's
 * headings — and Winbolt on the same site can differ from both.
 *
 * THE FORM BINDS TO `texts`, the raw overrides for the chosen scope, and never
 * to the resolved wording. Binding to the resolved text would fill the inputs
 * with inherited sentences as if an operator had typed them, and the next Save
 * would copy the whole site down into one casino.
 *
 * Each empty field shows what it will fall back to as placeholder text: the
 * site-wide value when a casino is selected, otherwise the catalogue's
 * canonical wording — which is a HINT, because a site may ship its own text
 * for that string and an untouched key is never published.
 */
const route = useRoute()
const router = useRouter()
const toast = useToast()

const siteId = Number(route.params.id)
const site = ref<Site | null>(null)
const data = ref<OfferPageCopy | null>(null)
const texts = ref<Record<string, string | null>>({})
const casinoId = ref<number | null>(null)
const loading = ref(false)
const saving = ref(false)
const resetting = ref(false)
const confirmingReset = ref(false)

/** "Site default" plus every casino attached here, with its override count. */
const scopeOptions = computed(() => [
  { id: null as number | null, label: 'Site default — all casinos', overrides: 0 },
  ...(data.value?.casinos ?? []).map((c) => ({
    id: c.id as number | null,
    label: c.overrides > 0 ? `${c.name} (${c.overrides} changed)` : c.name,
    overrides: c.overrides,
  })),
])

/**
 * The catalogue, in the server's order, grouped into cards.
 *
 * Under a casino the SITE-ONLY keys are DROPPED rather than disabled. The
 * /special-offers listing shows many casinos at once, and the header,
 * newsletter bar and footer wrap every page on the site — so there is no
 * casino whose wording either could be, and the API refuses those keys on a
 * casino scope. Showing a field that cannot be saved is worse than not showing
 * it.
 *
 * Falls back to `listing_keys` so a screen pointed at a backend that predates
 * the chrome keys still hides what that backend will refuse.
 */
const groups = computed((): Array<{ name: string; keys: string[] }> => {
  const siteOnly = new Set(data.value?.site_only_keys ?? data.value?.listing_keys ?? [])
  const casinoScoped = data.value?.scope.casino_id !== null && data.value?.scope.casino_id !== undefined
  const out: Array<{ name: string; keys: string[] }> = []

  for (const [key, spec] of Object.entries(data.value?.catalogue ?? {})) {
    if (casinoScoped && siteOnly.has(key)) continue
    const last = out[out.length - 1]
    if (last !== undefined && last.name === spec.group) last.keys.push(key)
    else out.push({ name: spec.group, keys: [key] })
  }

  return out
})

const changedCount = computed((): number => {
  const shown = new Set(groups.value.flatMap((g) => g.keys))
  return Object.entries(texts.value).filter(([k, v]) => shown.has(k) && (v ?? '').trim() !== '').length
})

const scopeLabel = computed((): string =>
  data.value?.scope.casino_name ?? (site.value?.name ?? 'this site'),
)

/** What this field falls back to when it is left empty. */
function placeholderFor(key: string): string {
  const inherited = data.value?.inherited[key]
  if (inherited !== undefined && inherited !== '') return inherited
  return data.value?.catalogue[key]?.default ?? ''
}

/** Where that fallback comes from, said plainly under the field. */
function sourceFor(key: string): string {
  if ((texts.value[key] ?? '').trim() !== '') return ''
  const inherited = data.value?.inherited[key]
  if (inherited !== undefined && inherited !== '') return "Inherited from this site's wording"
  return "Using the page's own text"
}

function apply(payload: OfferPageCopy): void {
  data.value = payload
  // A copy: binding v-model straight to `data.texts` would mutate the object
  // the placeholders and the change count are read from.
  texts.value = { ...payload.texts }
  casinoId.value = payload.scope.casino_id
}

async function load(scope: number | null): Promise<void> {
  loading.value = true
  try {
    apply((await copyApi.getOfferPageCopy(siteId, scope)).data)
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not load the page texts.', life: 4000 })
  } finally {
    loading.value = false
  }
}

async function save(): Promise<void> {
  saving.value = true
  try {
    // Send only the fields this scope is showing. Under a casino that drops
    // the site-only keys, which the API would otherwise refuse — and refuse
    // the whole save with them.
    const shown = new Set(groups.value.flatMap((g) => g.keys))
    const payload = Object.fromEntries(
      Object.entries(texts.value).filter(([key]) => shown.has(key)),
    )
    apply((await copyApi.updateOfferPageCopy(siteId, casinoId.value, { texts: payload })).data)
    toast.add({
      severity: 'success',
      summary: 'Saved',
      detail: `Texts saved for ${scopeLabel.value}. Offer pages rebuild shortly.`,
      life: 3000,
    })
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not save the page texts.', life: 4000 })
  } finally {
    saving.value = false
  }
}

async function resetScope(): Promise<void> {
  resetting.value = true
  try {
    apply((await copyApi.resetOfferPageCopy(siteId, casinoId.value)).data)
    confirmingReset.value = false
    toast.add({ severity: 'success', summary: 'Reset', detail: `${scopeLabel.value} is back on what it inherits.`, life: 3000 })
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not reset this scope.', life: 4000 })
  } finally {
    resetting.value = false
  }
}

// Switching scope RELOADS rather than reusing what is on screen: the inherited
// placeholders differ per scope, and unsaved edits must not follow the picker
// into another casino and be saved there.
watch(casinoId, (next, previous) => {
  if (next !== previous && next !== (data.value?.scope.casino_id ?? null)) void load(next)
})

onMounted(async () => {
  await Promise.all([
    load(null),
    sitesApi
      .getSite(siteId)
      .then((r) => (site.value = r.data))
      .catch(() => (site.value = null)),
  ])
})
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between">
      <Button label="Back to sites" icon="pi pi-arrow-left" text severity="secondary" @click="router.push({ name: 'sites' })" />
      <h2 class="text-lg font-semibold text-gray-900">
        Offer page texts<span v-if="site" class="text-gray-400"> — {{ site.name }}</span>
      </h2>
      <div class="flex items-center gap-2">
        <Button
          label="Reset this scope"
          icon="pi pi-undo"
          text
          severity="secondary"
          :disabled="changedCount === 0"
          @click="confirmingReset = true"
        />
        <Button label="Save texts" icon="pi pi-check" :loading="saving" @click="save" />
      </div>
    </div>

    <div class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <label class="mb-1 block text-xs font-medium text-gray-600">These texts apply to</label>
      <Select
        v-model="casinoId"
        :options="scopeOptions"
        option-label="label"
        option-value="id"
        class="w-full sm:w-[28rem]"
      />
      <p class="mt-2 text-xs text-gray-500">
        <strong>Site default</strong> is what every casino on this site uses. Pick a casino to give
        that operator its own wording here — it inherits every field you leave empty, so BitStarz
        can have its own claim steps while reading the site's headings.
      </p>
      <p v-if="data && data.scope.casino_id !== null" class="mt-1 text-xs text-gray-500">
        The <strong>Offers listing page</strong>, <strong>Header &amp; navigation</strong>,
        <strong>Newsletter bar</strong> and <strong>Site footer</strong> groups are hidden here.
        <code>/special-offers</code> lists every casino at once, and the header, newsletter bar and
        footer wrap every page on the site — so none of them belongs to one operator. Set those on
        <strong>Site default</strong>.
      </p>
    </div>

    <div class="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800">
      <p>
        Every field is <strong>optional</strong>. Leave one empty and it falls back to what the grey
        text shows — the site's wording, or the text the page itself ships.
      </p>
      <p class="mt-1">
        Tokens are replaced when the page renders:
        <code class="mr-1 rounded bg-white/70 px-1">{casino}</code>
        <code class="mr-1 rounded bg-white/70 px-1">{code}</code>
        <code class="mr-1 rounded bg-white/70 px-1">{bonus}</code>
        <code class="mr-1 rounded bg-white/70 px-1">{bonuses}</code>
        <code class="mr-1 rounded bg-white/70 px-1">{min_deposit}</code>
        <code class="mr-1 rounded bg-white/70 px-1">{bonus_type}</code>
        <code class="rounded bg-white/70 px-1">{site}</code>
      </p>
      <p class="mt-1">
        Not every design has every part. The sticky-bar button, the line under the button, the
        &ldquo;Claim it in 3 steps&rdquo; block, the ticked line under the artwork, the Key terms
        &ldquo;Offer by&rdquo; row and the More-offers section each exist on some of the sites only
        — a field for a part this site does not draw saves fine and never appears. The table in
        <code class="rounded bg-white/70 px-1">sites/CLAUDE.md</code> says which design has which.
      </p>
      <p class="mt-1 text-blue-700">
        {{ changedCount }} field<span v-if="changedCount !== 1">s</span> changed for
        <strong>{{ scopeLabel }}</strong>.
      </p>
    </div>

    <div v-if="loading" class="py-8 text-center text-sm text-gray-400">Loading…</div>

    <div v-else-if="data" class="space-y-3">
      <div
        v-for="group in groups"
        :key="group.name"
        class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm"
      >
        <h3 class="text-sm font-semibold text-gray-800">{{ group.name }}</h3>

        <div class="mt-3 space-y-3">
          <div v-for="key in group.keys" :key="key">
            <label class="mb-1 block text-xs font-medium text-gray-600">
              {{ data.catalogue[key].label }}
              <span v-if="data.catalogue[key].tokens.length" class="ml-1 font-normal text-gray-400">
                <code v-for="t in data.catalogue[key].tokens" :key="t" class="mr-1">{{ t }}</code>
              </span>
            </label>
            <Textarea
              v-if="data.catalogue[key].multiline"
              v-model="texts[key]"
              rows="2"
              fluid
              :placeholder="placeholderFor(key)"
            />
            <InputText v-else v-model="texts[key]" fluid :placeholder="placeholderFor(key)" />
            <p v-if="sourceFor(key)" class="mt-1 text-[11px] text-gray-400">{{ sourceFor(key) }}</p>
          </div>
        </div>
      </div>
    </div>

    <ConfirmDeleteDialog
      v-model:visible="confirmingReset"
      header="Reset offer page texts"
      confirm-label="Reset"
      confirm-icon="pi pi-undo"
      :loading="resetting"
      note="Only this scope is cleared. Other casinos, and the site default, are untouched."
      @confirm="resetScope"
    >
      Discard all <strong>{{ changedCount }}</strong> changed field<span v-if="changedCount !== 1">s</span>
      for <strong>{{ scopeLabel }}</strong>?
    </ConfirmDeleteDialog>
  </div>
</template>
