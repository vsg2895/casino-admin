<script setup lang="ts">
import { computed, ref } from 'vue'
import InputText from 'primevue/inputtext'
import { useToast } from 'primevue/usetoast'
import { uploadImage } from '@/api/uploads'
import { STORAGE_BASE_URL } from '@/config/urls'

/**
 * An image URL that can also be UPLOADED.
 *
 * Every email template here takes its artwork as a URL, and the URL an
 * operator has to hand is usually somebody else's — a SendGrid CDN link, a
 * Dropbox share, the affiliate's own host. Those work until the day they do
 * not: the file moves, the account lapses, the link rots, and a campaign that
 * already shipped renders a broken image in every inbox it reached. Uploading
 * puts the file on OUR public disk and writes OUR absolute URL back into the
 * same field, so the mail points at a host this platform controls.
 *
 * ── WHICH of our hosts ──────────────────────────────────────────────────────
 *
 * `siteUrl` is the public origin of the site the email goes out AS — the
 * template's own site for a per-site promotion, the fixed brand for the
 * after-verification one. Given it, an upload is written as
 * `<siteUrl>/media/<path>` rather than as the API's `…/storage/<path>`.
 *
 * The bytes are the same file either way: every public site serves `/media/*`
 * from the API's storage disk (`src/app/media/[...path]/route.ts`). What
 * changes is the HOST in the inbox — the sending domain rather than the shared
 * API one. That is what the mailbox providers see beside the From address, and
 * it keeps one site's mail from naming the host every other site also uses.
 *
 * Without `siteUrl` (an upload with no sending site in context) the API's own
 * absolute URL is written, exactly as before.
 *
 * It is a plain field with an Upload button beside it, not a dropzone, for
 * two reasons: an external URL stays a first-class answer (nothing is forced
 * through the uploader), and the value is a URL rather than a stored path —
 * an inbox cannot resolve `uploads/banner/x.webp`.
 *
 * `type="banner"` is the right size for a hero: the backend normalises to
 * WebP at 1600px, against 800 for `image`.
 */
const props = withDefaults(
  defineProps<{
    /** Null is how these templates spell "no image"; treated as empty. */
    modelValue: string | null
    placeholder?: string
    /** Backend size profile — 1600px for a banner, 800 for anything else. */
    type?: 'image' | 'banner'
    /** Preview height class; a hero is wide and short. */
    previewClass?: string
    /**
     * The sending site's public origin, e.g. `https://viglinksi.com`. An
     * upload is written under it as `/media/<path>`. Omit it and the upload
     * keeps the API's own storage URL.
     */
    siteUrl?: string | null
  }>(),
  {
    placeholder: 'https://… (or upload)',
    type: 'banner',
    previewClass: 'mt-2 max-h-32 w-full rounded-md border border-gray-200 object-contain',
    siteUrl: null,
  },
)

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const toast = useToast()
const uploading = ref(false)

/**
 * Whether the current value already lives on our own storage.
 *
 * Said out loud under the field, because "is this link ours?" is the whole
 * question this control exists to answer, and a 90-character CDN URL in a
 * 40-character input does not answer it.
 */
const value = computed(() => props.modelValue ?? '')

/** The sending origin with any trailing slash gone, so one `/` is ever joined. */
const origin = computed(() => (props.siteUrl ?? '').replace(/\/+$/, ''))

/**
 * The stored path behind a `<siteUrl>/media/<path>` value — one this field
 * wrote. Matched against THIS field's own origin rather than against any
 * `/media/` URL: plenty of other hosts serve a path called that, and treating
 * `https://cdn.example.com/media/x.jpg` as ours would both mislabel it and
 * preview it from a storage path that does not exist.
 */
const mediaPath = computed(() => {
  const prefix = origin.value === '' ? null : `${origin.value}/media/`

  return prefix !== null && value.value.startsWith(prefix) ? value.value.slice(prefix.length) : null
})

const isOurs = computed(
  () => mediaPath.value !== null || value.value.startsWith(`${STORAGE_BASE_URL}/storage/`),
)

/**
 * What the thumbnail below the field loads.
 *
 * A `/media/` URL is resolved back to the API's storage disk rather than
 * fetched from the public site: the file is on the API the moment it is
 * uploaded, while the site serves it only once that site is deployed. The
 * admin preview would otherwise be broken for a freshly uploaded image —
 * which is the one moment it is actually looked at.
 */
const previewSrc = computed(() =>
  mediaPath.value !== null ? `${STORAGE_BASE_URL}/storage/${mediaPath.value}` : value.value,
)

async function onPick(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]

  if (!file) return

  uploading.value = true
  try {
    const { url, path } = await uploadImage(file, props.type)
    emit('update:modelValue', origin.value ? `${origin.value}/media/${path}` : url)
    toast.add({ severity: 'success', summary: 'Image uploaded — save to apply', life: 2500 })
  } catch {
    toast.add({ severity: 'error', summary: 'Upload failed', detail: 'Try a different image.', life: 4000 })
  } finally {
    uploading.value = false
    // Cleared so picking the SAME file again still fires a change event.
    input.value = ''
  }
}
</script>

<template>
  <div>
    <div class="flex flex-wrap items-center gap-2">
      <InputText
        :model-value="value"
        fluid
        class="min-w-0 flex-1"
        :placeholder="placeholder"
        @update:model-value="emit('update:modelValue', $event ?? '')"
      />
      <label
        class="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md border border-gray-300 px-3 text-sm font-medium text-gray-700 hover:bg-gray-50"
        :class="uploading ? 'pointer-events-none opacity-60' : ''"
      >
        <i :class="uploading ? 'pi pi-spin pi-spinner' : 'pi pi-upload'" class="text-xs" />
        {{ uploading ? 'Uploading…' : 'Upload' }}
        <input type="file" accept="image/*" class="hidden" :disabled="uploading" @change="onPick" />
      </label>
    </div>

    <p v-if="value && isOurs" class="mt-1 text-xs text-emerald-700">
      Hosted on our own server — this link cannot be moved or revoked by anyone else.
      <template v-if="mediaPath">
        It is served from the sending site's own domain, which is the host the inbox sees.
      </template>
    </p>
    <p v-else-if="value" class="mt-1 text-xs text-amber-700">
      External link. It renders fine, but whoever owns that host can move or delete the file —
      upload it to serve the image from our own domain.
    </p>

    <img v-if="value" :src="previewSrc" alt="" :class="previewClass" />
  </div>
</template>
