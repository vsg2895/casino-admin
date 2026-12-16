<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import InputText from 'primevue/inputtext'
import InputNumber from 'primevue/inputnumber'
import Textarea from 'primevue/textarea'
import ToggleSwitch from 'primevue/toggleswitch'
import Checkbox from 'primevue/checkbox'
import Message from 'primevue/message'
import Select from 'primevue/select'
import { useToast } from 'primevue/usetoast'
import axios from 'axios'
import * as api from '@/api/bonusCategories'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import { listSpecialOffers } from '@/api/specialOffers'
import { uploadCategoryLogo } from '@/api/categories'
import { casinoOptionsFromOffers } from '@/utils/casinoOptions'
import { STORAGE_BASE_URL } from '@/config/urls'
import type { BonusCategory } from '@shared/types/bonusCategory'
import type { SpecialOffer } from '@shared/types/specialOffer'
import type { ErrorResponse } from '@shared/types/api'

/**
 * Bonus categories — the sub-items under the Bonus menu.
 *
 * One row drives TWO surfaces: an entry in the header's Bonus dropdown and a
 * section on the home page. That is why there is no separate "menu" screen to
 * keep in step with this one — a menu maintained beside a page drifts, and the
 * first symptom is a menu item leading to a section that no longer exists.
 *
 * Global, not per-site: a bonus type is a property of the offer. Which sites
 * publish the area at all is the `bonus_enabled` switch in each site's settings.
 */

const toast = useToast()
const items = ref<BonusCategory[]>([])
const loading = ref(false)
const busyId = ref<number | null>(null)

/*
 * Filter by casino: the categories that casino has offers filed under, with
 * the Offers column counting only that casino's. Categories are linked to
 * casinos only THROUGH offers, so the offers list (the same one the Special
 * Offers screen loads) is the whole source — options and counts are worked
 * out here, with no request of their own. Never fatal: without it the screen
 * is the plain list it always was.
 */
const offers = ref<SpecialOffer[]>([])
const casinoId = ref<number | null>(null)
const casinoOptions = computed(() => casinoOptionsFromOffers(offers.value))
/** Offers per category for the chosen casino; null when no casino is chosen. */
const casinoCounts = computed<Map<number, number> | null>(() => {
  if (casinoId.value === null) return null
  const counts = new Map<number, number>()
  for (const o of offers.value) {
    if (o.casino_id === casinoId.value && o.bonus_category_id !== null) {
      counts.set(o.bonus_category_id, (counts.get(o.bonus_category_id) ?? 0) + 1)
    }
  }
  return counts
})
const visibleItems = computed(() =>
  casinoCounts.value === null ? items.value : items.value.filter((c) => (casinoCounts.value!.get(c.id) ?? 0) > 0),
)

async function loadOffers(): Promise<void> {
  try {
    offers.value = (await listSpecialOffers()).data
  } catch {
    offers.value = []
  }
}

const showDialog = ref(false)
const editingId = ref<number | null>(null)
const saving = ref(false)
const deleting = ref<BonusCategory | null>(null)

const form = ref({
  name: '',
  /** null = "build it from the name on save" (the model mints one when blank). */
  slug: null as string | null,
  description: '' as string | null,
  icon_path: null as string | null,
  position: 0,
  active: true,
})

// ── The public link ──────────────────────────────────────────────────────────
//
// `/bonuses/<slug>` is indexed, linked from every site's Bonus menu and sitting
// in sent email, so the address is minted once and then OWNED BY THE EDITOR:
// renaming a category never moves it. The same contract the casino and special
// offer forms carry, and the same control — a checkbox rather than a button,
// because a button can only push in one direction and says nothing about which
// of the two modes a row is in.

/** What the name would produce — the backend generator, mirrored for preview. */
function previewSlug(name: string): string {
  return (name || '')
    .toLowerCase()
    .replace(/%/g, ' percent ')
    .replace(/&/g, ' and ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

const suggestedSlug = computed(() => previewSlug(form.value.name ?? ''))

/**
 * CHECKED: the address is the generator's. The field is read-only, shows what
 * the current name produces, and the form posts an EMPTY slug which the server
 * rebuilds on save.
 *
 * UNCHECKED: the address is the editor's, stored exactly as typed — underscores
 * included.
 */
const fromName = ref(true)

/** The last address typed, kept while the box is checked, so unticking it
 *  hands back what was there rather than an empty field. */
const typedSlug = ref('')

/** The address the row had when the dialog opened — what any 301 will come
 *  from, and what {@link movesCatchAll} compares against. */
const originalSlug = ref('')

watch(fromName, (on) => {
  if (on) {
    const current = (form.value.slug ?? '').trim()
    if (current !== '') typedSlug.value = current
    form.value.slug = null

    return
  }

  form.value.slug = typedSlug.value !== '' ? typedSlug.value : suggestedSlug.value
})

/** What the Link input shows and writes. Disabled while the box is checked, so
 *  the setter cannot fire and the getter simply previews the generator. */
const linkField = computed({
  get: (): string => (fromName.value ? suggestedSlug.value : (form.value.slug ?? '')),
  set: (value: string): void => {
    typedSlug.value = value
    form.value.slug = value
  },
})

/**
 * The stored address has fallen out of step with the name — "I renamed this and
 * the link still says the old name". Surfaced as a hint, never acted on: the
 * address moves only when someone asks it to.
 */
/**
 * The ONE slug a site's code still names.
 *
 * `special-offers` is the catch-all type, and every site's home-page chip row
 * hides that chip by matching this exact string (`CATCH_ALL_SLUG` in
 * BonusCategoryNav.tsx). Moving the link leaves the category working — the
 * 301 keeps its page reachable — but the chip stops being hidden and appears
 * in the row. Worth saying before the save, not after.
 */
const movesCatchAll = computed(
  () => editingId.value !== null && originalSlug.value === 'special-offers' && linkField.value !== 'special-offers',
)

const slugDiffers = computed(
  () =>
    editingId.value !== null &&
    !fromName.value &&
    suggestedSlug.value !== '' &&
    (form.value.slug ?? '').trim() !== '' &&
    (form.value.slug as string).trim() !== suggestedSlug.value,
)

// ── Icon ─────────────────────────────────────────────────────────────────────
//
// The chip artwork: a bonus type is a button on the home page of every site that
// publishes the area, and the icon is what makes a row of them scannable.
//
// The SAME endpoint the casino-category logo uses — it is an "upload one safe
// SVG" route, not a categories-only one, and it sanitises the file server-side
// before anything is written to disk. A second endpoint doing the identical job
// would be a second place for that security step to drift.
//
// The file goes up on its own request and only its PATH is held here, so a
// cancelled dialog never leaves a half-saved icon and a failed save never
// discards one the editor already picked.
const uploading = ref(false)

/** A stored path resolved against the API origin's /storage mount. */
function iconUrl(path: string | null | undefined): string | null {
  if (!path) return null
  return /^https?:\/\//.test(path) ? path : `${STORAGE_BASE_URL}/storage/${path}`
}

async function pickIcon(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return

  uploading.value = true
  try {
    form.value.icon_path = await uploadCategoryLogo(file)
  } catch (e: unknown) {
    const data = axios.isAxiosError(e) ? (e.response?.data as ErrorResponse | undefined) : undefined
    toast.add({
      severity: 'error',
      summary: 'Upload failed',
      // The server explains SVG-only and the size cap; passing it through beats
      // a generic message the editor cannot act on.
      detail: data?.errors?.file?.[0] ?? data?.message ?? 'Could not upload that file.',
      life: 5000,
    })
  } finally {
    uploading.value = false
    // Cleared so picking the SAME file again still fires a change event.
    input.value = ''
  }
}

async function reload(): Promise<void> {
  loading.value = true
  try {
    items.value = await api.listBonusCategories()
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not load bonus categories.', life: 4000 })
  } finally {
    loading.value = false
  }
}

function openCreate(): void {
  editingId.value = null
  form.value = {
    name: '',
    slug: null,
    description: null,
    icon_path: null,
    position: (items.value.at(-1)?.position ?? 0) + 10,
    active: true,
  }
  // A new category has no address to protect, so the generator owns it until
  // someone says otherwise.
  typedSlug.value = ''
  originalSlug.value = ''
  fromName.value = true
  showDialog.value = true
}

function openEdit(row: BonusCategory): void {
  editingId.value = row.id
  form.value = {
    name: row.name,
    slug: row.slug,
    description: row.description,
    icon_path: row.icon_path,
    position: row.position,
    active: row.active,
  }
  typedSlug.value = row.slug
  originalSlug.value = row.slug
  // Ticked only when the stored address is exactly what this name produces —
  // i.e. nobody has taken it over. Set before the watcher can fire, so opening
  // the dialog never rewrites a slug by itself.
  fromName.value = row.slug === previewSlug(row.name)
  if (fromName.value) form.value.slug = null
  showDialog.value = true
}

async function save(): Promise<void> {
  if (!form.value.name.trim()) {
    toast.add({ severity: 'warn', summary: 'Name required', detail: 'Give the category a name.', life: 3000 })
    return
  }
  saving.value = true
  try {
    if (editingId.value === null) {
      await api.createBonusCategory({ ...form.value })
    } else {
      await api.updateBonusCategory(editingId.value, { ...form.value })
    }
    showDialog.value = false
    await reload()
  } catch (e: unknown) {
    // The link can be rejected — taken by another category, or holding a
    // character a URL cannot. The server says which; a generic message would
    // leave the editor guessing at a field they can fix.
    const data = axios.isAxiosError(e) ? (e.response?.data as ErrorResponse | undefined) : undefined
    toast.add({
      severity: 'error',
      summary: 'Error',
      detail: data?.errors?.slug?.[0] ?? data?.errors?.name?.[0] ?? data?.message ?? 'Could not save that category.',
      life: 5000,
    })
  } finally {
    saving.value = false
  }
}

/**
 * Inline edits. Patched locally on success rather than refetching — a reload
 * would reorder the table under the cursor the instant a position changes.
 */
async function patchRow(row: BonusCategory, changes: Partial<BonusCategory>): Promise<void> {
  busyId.value = row.id
  try {
    await api.updateBonusCategory(row.id, changes)
    Object.assign(row, changes)
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not save that change.', life: 4000 })
    await reload()
  } finally {
    busyId.value = null
  }
}

async function confirmDelete(): Promise<void> {
  const row = deleting.value
  if (!row) return
  try {
    const { message } = await api.deleteBonusCategory(row.id)
    // The API says how many offers were orphaned; repeating it verbatim beats
    // inventing a cheerier summary of a destructive action.
    toast.add({ severity: 'success', summary: 'Deleted', detail: message, life: 6000 })
    deleting.value = null
    await reload()
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not delete that category.', life: 4000 })
  }
}

onMounted(() => {
  void reload()
  void loadOffers()
})
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-xl font-semibold text-gray-900">Bonus Categories</h1>
        <p class="mt-0.5 text-sm text-gray-500">
          The sub-items under the <strong>Bonus</strong> menu. Each one is also a section on the
          home page, listing the special offers filed under it.
        </p>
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
        <Button label="New category" icon="pi pi-plus" @click="openCreate" />
      </div>
    </div>

    <Message severity="info" :closable="false" class="text-sm">
      A category appears in the menu and on the home page only while it is <strong>shown</strong>
      AND has at least one visible offer on that site. An empty heading is never rendered — which
      is what stops a menu entry from leading to a section that is not there.
      Each site publishes the whole area via <strong>Sites → Edit → Bonus area</strong>.
    </Message>

    <div class="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
      <DataTable :value="visibleItems" :loading="loading" striped-rows data-key="id" :pt="{ root: { class: 'text-sm' } }">
        <template #empty>
          <div class="py-10 text-center text-sm text-gray-400">
            {{ casinoId !== null ? 'This casino has no offers in any bonus category.' : 'No bonus categories yet.' }}
          </div>
        </template>

        <Column header="Icon" :style="{ width: '72px' }">
          <template #body="{ data }">
            <img
              v-if="iconUrl(data.icon_path)"
              :src="iconUrl(data.icon_path)!"
              :alt="`${data.name} icon`"
              class="h-8 w-8 rounded-lg"
            />
            <!-- A placeholder, not an empty cell: a type with no icon still
                 renders a chip on the sites, just without the mark, and the
                 editor should be able to see which ones those are. -->
            <span v-else class="inline-block h-8 w-8 rounded-lg border border-dashed border-gray-300" />
          </template>
        </Column>

        <Column header="Name">
          <template #body="{ data }">
            <span class="font-medium text-gray-900">{{ data.name }}</span>
            <p class="font-mono text-xs text-gray-400">{{ data.slug }}</p>
            <p v-if="data.description" class="mt-0.5 text-xs text-gray-500">{{ data.description }}</p>
          </template>
        </Column>

        <Column header="Shown" :style="{ width: '90px' }">
          <template #body="{ data }">
            <ToggleSwitch
              :model-value="data.active"
              :disabled="busyId === data.id"
              @update:model-value="(v: boolean) => patchRow(data, { active: v })"
            />
          </template>
        </Column>

        <Column header="Offers" :style="{ width: '90px' }">
          <template #body="{ data }">
            <!-- With a casino chosen: that casino's offers, out of the category's total. -->
            <span v-if="casinoCounts" class="text-gray-700">
              {{ casinoCounts.get(data.id) ?? 0 }}<span class="text-gray-400"> / {{ data.offers_count ?? 0 }}</span>
            </span>
            <span v-else :class="data.offers_count ? 'text-gray-700' : 'text-amber-600'">
              {{ data.offers_count ?? 0 }}
            </span>
          </template>
        </Column>

        <Column header="Position" :style="{ width: '120px' }">
          <template #body="{ data }">
            <InputNumber
              :model-value="data.position"
              :min="0"
              :max="9999"
              :allow-empty="false"
              :input-style="{ width: '3.5rem' }"
              :disabled="busyId === data.id"
              @update:model-value="(v: number) => v !== data.position && patchRow(data, { position: v })"
            />
          </template>
        </Column>

        <Column header="Actions" :style="{ width: '110px' }">
          <template #body="{ data }">
            <Button icon="pi pi-pencil" text severity="secondary" size="small" @click="openEdit(data)" />
            <Button icon="pi pi-trash" text severity="danger" size="small" @click="deleting = data" />
          </template>
        </Column>
      </DataTable>
    </div>

    <Dialog v-model:visible="showDialog" modal :header="editingId ? 'Edit category' : 'New category'" :style="{ width: '520px' }">
      <div class="space-y-4">
        <div>
          <label class="mb-1 block text-xs font-medium text-gray-600">Name</label>
          <InputText v-model="form.name" fluid placeholder="No Deposit" />
          <p v-if="editingId" class="mt-1 text-xs text-gray-400">
            Renaming changes the label everywhere. The link below does not follow it.
          </p>
        </div>

        <div>
          <label class="mb-1 block text-xs font-medium text-gray-600">Link</label>
          <InputText
            v-model="linkField"
            :disabled="fromName"
            fluid
            placeholder="type the address, e.g. no_deposit_offers"
            :class="fromName ? 'opacity-70' : ''"
          />
          <!-- The MODE, under the field it governs: ticked, the generator owns
               the address and the field is read-only; unticked, the editor owns
               it and it is saved exactly as typed. -->
          <label class="mt-2 flex items-start gap-2 text-xs text-gray-600">
            <Checkbox v-model="fromName" binary />
            <span>
              <strong>Build the link from the name.</strong>
              Untick to write it yourself — what you type is saved exactly as typed,
              underscores included.
            </span>
          </label>
          <p class="mt-1 text-xs text-gray-500">
            <span class="font-mono break-all text-gray-700">/bonuses/{{ linkField || '…' }}</span>
            <span class="text-gray-400"> — on every site that publishes the Bonus area.</span>
          </p>
          <p v-if="fromName" class="mt-1 text-xs text-gray-500">
            The address follows the name while this is ticked. It is rebuilt on save, so changing
            the name here changes the link, and a 301 is written from the old one.
          </p>
          <p v-else class="mt-1 text-xs text-gray-500">
            Lowercase letters, numbers, hyphens and underscores.
            <strong>Renaming the category does not change it</strong>, and changing it here saves a
            301 from the old address on every site the Bonus area is on — so links already shared,
            indexed or sent in email keep working.
          </p>
          <!-- Drift is the NORMAL state after a rename, not a fault: the stored
               address is deliberately left where it is. Said once, quietly. -->
          <p v-if="movesCatchAll" class="mt-1 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
            <strong>special-offers</strong> is the catch-all type, and each site's home-page chip
            row hides that one chip by name. Moving this link keeps the page working through the
            301, but the chip will start showing in the row until the sites are updated.
          </p>
          <p v-if="slugDiffers" class="mt-1 text-xs text-amber-700">
            The name would now produce <span class="font-mono">{{ suggestedSlug }}</span>. The link
            stays as it is unless you change it.
          </p>
        </div>

        <div>
          <label class="mb-1 block text-xs font-medium text-gray-600">Description</label>
          <Textarea v-model="form.description" rows="2" fluid placeholder="Optional line under the section heading" />
        </div>

        <div>
          <label class="mb-1 block text-xs font-medium text-gray-600">Icon</label>
          <div class="flex items-center gap-3">
            <img
              v-if="iconUrl(form.icon_path)"
              :src="iconUrl(form.icon_path)!"
              alt=""
              class="h-12 w-12 rounded-xl"
            />
            <span v-else class="grid h-12 w-12 place-items-center rounded-xl border border-dashed border-gray-300 text-gray-300">
              <i class="pi pi-image" />
            </span>

            <label
              class="cursor-pointer rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
              :class="uploading ? 'pointer-events-none opacity-60' : ''"
            >
              {{ uploading ? 'Uploading…' : form.icon_path ? 'Change icon' : 'SVG icon' }}
              <input type="file" accept=".svg,image/svg+xml" class="hidden" @change="pickIcon" />
            </label>

            <Button
              v-if="form.icon_path"
              icon="pi pi-times"
              text
              severity="secondary"
              size="small"
              aria-label="Remove icon"
              @click="form.icon_path = null"
            />
          </div>
          <p class="mt-1 text-xs text-gray-400">
            SVG only, 256 KB max. Shown in the bonus strip at the top of each site's home page —
            a square mark reads best, since it renders at 22px there.
          </p>
        </div>

        <div>
          <label class="mb-1 block text-xs font-medium text-gray-600">Position</label>
          <InputNumber v-model="form.position" :min="0" :max="9999" fluid />
          <p class="mt-1 text-xs text-gray-400">Lower comes first, in the menu and on the page.</p>
        </div>

        <div class="flex items-center justify-between gap-4 rounded-lg border border-gray-200 p-3">
          <div>
            <label class="text-sm text-gray-700">Shown on the site</label>
            <p class="mt-0.5 text-xs text-gray-500">
              Off removes both the menu entry and the home-page section, and keeps the offers
              filed under it untouched.
            </p>
          </div>
          <ToggleSwitch v-model="form.active" />
        </div>
      </div>

      <template #footer>
        <Button label="Cancel" text @click="showDialog = false" />
        <Button :label="editingId ? 'Save' : 'Create category'" icon="pi pi-check" :loading="saving" @click="save" />
      </template>
    </Dialog>

    <ConfirmDeleteDialog
      :visible="deleting !== null"
      header="Delete category"
      @update:visible="deleting = null"
      @confirm="confirmDelete"
    >
      <p class="mb-2">Delete <strong>{{ deleting?.name }}</strong>?</p>
      <p v-if="deleting?.offers_count" class="mt-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">{{ deleting.offers_count }} offer(s) are filed here. They are <strong>not</strong> deleted — they become uncategorised and stop showing in the Bonus area until filed again.</p>
    </ConfirmDeleteDialog>
  </div>
</template>
