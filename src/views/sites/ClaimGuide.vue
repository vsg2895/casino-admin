<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import * as claimApi from '@/api/siteClaimGuide'
import * as sitesApi from '@/api/sites'
import type { SiteClaimGuide, SiteClaimGuideFields } from '@shared/types/siteClaimGuide'
import type { Site } from '@shared/types/site'

/**
 * The "Claim it in 3 steps" block on this site's special-offer pages.
 *
 * EVERY FIELD IS AN OVERRIDE. Empty means "use the wording the site ships",
 * and the shipped wording is what the field shows as placeholder text — so an
 * operator clearing a field can read exactly what will take its place before
 * they do it. Changing one sentence leaves the other eight on the default,
 * which keeps inheriting later improvements.
 *
 * The form binds to `fields` (the raw overrides) and never to the resolved
 * wording. Binding to the resolved text would fill the inputs with the
 * defaults, and the next Save would freeze all nine as this site's own copy.
 */
const route = useRoute()
const router = useRouter()
const toast = useToast()

const siteId = Number(route.params.id)
const site = ref<Site | null>(null)
const guide = ref<SiteClaimGuide | null>(null)
const fields = ref<SiteClaimGuideFields | null>(null)
const loading = ref(false)
const saving = ref(false)
const resetting = ref(false)
const confirmingReset = ref(false)

/** Stand-ins for the placeholders, matching the server's preview samples. */
const SAMPLE_CASINO = 'Parabet'
const SAMPLE_CODE = 'WELCOME100'

const CASINO_TOKEN = '{casino}'
const CODE_TOKEN = '{code}'

/** The two placeholders, for the help box. */
const TOKENS: Array<{ token: string; meaning: string }> = [
  { token: CASINO_TOKEN, meaning: "the operator's name, or “the casino” when the offer has none" },
  { token: CODE_TOKEN, meaning: 'the bonus code — only in the two code-step fields below' },
]

interface FieldSpec {
  key: keyof SiteClaimGuideFields
  label: string
  kind: 'title' | 'body'
}

interface SectionSpec {
  title: string
  note?: string
  fields: FieldSpec[]
}

const SECTIONS: SectionSpec[] = [
  {
    title: 'Heading',
    fields: [{ key: 'heading', label: 'Section heading', kind: 'title' }],
  },
  {
    title: 'Step 1',
    note: 'Shown on every offer.',
    fields: [
      { key: 'step_one_title', label: 'Title', kind: 'title' },
      { key: 'step_one_body', label: 'Body', kind: 'body' },
    ],
  },
  {
    title: 'Step 2',
    note: 'Shown on every offer.',
    fields: [
      { key: 'step_two_title', label: 'Title', kind: 'title' },
      { key: 'step_two_body', label: 'Body', kind: 'body' },
    ],
  },
  {
    title: 'Step 3 — offers with no bonus code',
    fields: [
      { key: 'step_three_title', label: 'Title', kind: 'title' },
      { key: 'step_three_body', label: 'Body', kind: 'body' },
    ],
  },
  {
    title: 'Step 3 — offers that have a bonus code',
    note: 'Replaces the step above whenever the offer carries a code.',
    fields: [
      { key: 'code_step_title', label: 'Title', kind: 'title' },
      { key: 'code_step_body', label: 'Body', kind: 'body' },
    ],
  },
]

/** How many of the nine fields this site has overridden. */
const overriddenCount = computed((): number => {
  if (fields.value === null) return 0
  return Object.values(fields.value).filter((v) => (v ?? '').trim() !== '').length
})

function defaultFor(key: keyof SiteClaimGuideFields): string {
  return guide.value?.defaults[key] ?? ''
}

function liveValue(key: keyof SiteClaimGuideFields): string {
  const own = (fields.value?.[key] ?? '').trim()
  return own !== '' ? own : defaultFor(key)
}

/**
 * The preview, substituted in the browser so it moves as the operator types.
 *
 * It mirrors SiteClaimGuide::resolve() on the server, and deliberately mirrors
 * only its two simple halves — empty falls back to the default, and the two
 * tokens are replaced. The authoritative copy is the server's; `guide.preview`
 * from the last load or save is what the page actually serves.
 */
function substitute(text: string, code: string): string {
  return text.split(CASINO_TOKEN).join(SAMPLE_CASINO).split(CODE_TOKEN).join(code)
}

const preview = computed(() => {
  const withCode = (code: string): Array<{ title: string; body: string }> => [
    { title: substitute(liveValue('step_one_title'), code), body: substitute(liveValue('step_one_body'), code) },
    { title: substitute(liveValue('step_two_title'), code), body: substitute(liveValue('step_two_body'), code) },
    code === ''
      ? { title: substitute(liveValue('step_three_title'), code), body: substitute(liveValue('step_three_body'), code) }
      : { title: substitute(liveValue('code_step_title'), code), body: substitute(liveValue('code_step_body'), code) },
  ]

  return {
    heading: substitute(liveValue('heading'), SAMPLE_CODE),
    without_code: withCode(''),
    with_code: withCode(SAMPLE_CODE),
  }
})

function apply(data: SiteClaimGuide): void {
  guide.value = data
  // A shallow copy: binding v-model straight to `guide.fields` would mutate the
  // object the preview's defaults are read from.
  fields.value = { ...data.fields }
}

async function reload(): Promise<void> {
  loading.value = true
  try {
    apply((await claimApi.getClaimGuide(siteId)).data)
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not load the claim steps.', life: 4000 })
  } finally {
    loading.value = false
  }
}

async function save(): Promise<void> {
  if (fields.value === null) return
  saving.value = true
  try {
    apply((await claimApi.updateClaimGuide(siteId, fields.value)).data)
    toast.add({
      severity: 'success',
      summary: 'Saved',
      detail: 'Claim steps saved. Offer pages rebuild shortly.',
      life: 3000,
    })
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not save the claim steps.', life: 4000 })
  } finally {
    saving.value = false
  }
}

async function resetToDefaults(): Promise<void> {
  resetting.value = true
  try {
    apply((await claimApi.resetClaimGuide(siteId)).data)
    confirmingReset.value = false
    toast.add({
      severity: 'success',
      summary: 'Reset',
      detail: 'This site is back on the shipped wording.',
      life: 3000,
    })
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not reset the claim steps.', life: 4000 })
  } finally {
    resetting.value = false
  }
}

onMounted(async () => {
  await Promise.all([
    reload(),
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
        Claim steps<span v-if="site" class="text-gray-400"> — {{ site.name }}</span>
      </h2>
      <div class="flex items-center gap-2">
        <Button
          label="Reset to defaults"
          icon="pi pi-undo"
          text
          severity="secondary"
          :disabled="overriddenCount === 0"
          @click="confirmingReset = true"
        />
        <Button label="Save steps" icon="pi pi-check" :loading="saving" @click="save" />
      </div>
    </div>

    <div class="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800">
      <p>
        This is the <strong>“Claim it in 3 steps”</strong> block on this site's special-offer pages.
        Every field is <strong>optional</strong>: leave one empty and the site keeps the wording it
        ships — shown in grey inside the box — so you can change one sentence and leave the rest
        alone.
      </p>
      <p class="mt-1">
        Placeholders:
        <span v-for="t in TOKENS" :key="t.token" class="mr-2">
          <code class="rounded bg-white/70 px-1">{{ t.token }}</code>
          <span class="text-blue-700"> — {{ t.meaning }}</span>
        </span>
      </p>
      <p class="mt-1 text-blue-700">
        {{ overriddenCount }} of 9 fields changed on this site.
      </p>
    </div>

    <div v-if="loading" class="py-8 text-center text-sm text-gray-400">Loading…</div>

    <div v-else-if="fields" class="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
      <div class="space-y-3">
        <div
          v-for="section in SECTIONS"
          :key="section.title"
          class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm"
        >
          <h3 class="text-sm font-semibold text-gray-800">{{ section.title }}</h3>
          <p v-if="section.note" class="mt-0.5 text-xs text-gray-500">{{ section.note }}</p>

          <div class="mt-3 space-y-3">
            <div v-for="f in section.fields" :key="f.key">
              <label class="mb-1 block text-xs font-medium text-gray-600">{{ f.label }}</label>
              <InputText
                v-if="f.kind === 'title'"
                v-model="fields[f.key]"
                fluid
                :placeholder="defaultFor(f.key)"
              />
              <Textarea
                v-else
                v-model="fields[f.key]"
                rows="2"
                fluid
                :placeholder="defaultFor(f.key)"
              />
            </div>
          </div>
        </div>
      </div>

      <!-- The block as a visitor reads it. Both third-step variants, because an
           operator cannot tell from the form which one a given offer shows. -->
      <div class="space-y-3">
        <div class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h3 class="text-sm font-semibold text-gray-800">Preview</h3>
          <p class="mt-0.5 text-xs text-gray-500">
            Placeholders filled with a sample casino (<strong>{{ SAMPLE_CASINO }}</strong>) and code
            (<strong>{{ SAMPLE_CODE }}</strong>).
          </p>

          <p class="mt-4 text-base font-bold text-gray-900">{{ preview.heading }}</p>

          <p class="mt-3 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
            Offer without a bonus code
          </p>
          <ol class="mt-2 space-y-2">
            <li
              v-for="(step, i) in preview.without_code"
              :key="`n${i}`"
              class="rounded-lg border border-gray-200 bg-gray-50 p-3"
            >
              <span class="inline-flex h-6 w-6 items-center justify-center rounded-full bg-gray-800 text-xs font-bold text-white">
                {{ i + 1 }}
              </span>
              <p class="mt-2 text-sm font-semibold text-gray-900">{{ step.title }}</p>
              <p class="mt-0.5 text-xs text-gray-600">{{ step.body }}</p>
            </li>
          </ol>

          <p class="mt-4 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
            Offer with a bonus code
          </p>
          <ol class="mt-2 space-y-2">
            <li
              v-for="(step, i) in preview.with_code"
              :key="`c${i}`"
              class="rounded-lg border border-gray-200 bg-gray-50 p-3"
            >
              <span class="inline-flex h-6 w-6 items-center justify-center rounded-full bg-gray-800 text-xs font-bold text-white">
                {{ i + 1 }}
              </span>
              <p class="mt-2 text-sm font-semibold text-gray-900">{{ step.title }}</p>
              <p class="mt-0.5 text-xs text-gray-600">{{ step.body }}</p>
            </li>
          </ol>
        </div>
      </div>
    </div>

    <ConfirmDeleteDialog
      v-model:visible="confirmingReset"
      header="Reset claim steps"
      confirm-label="Reset"
      confirm-icon="pi pi-undo"
      :loading="resetting"
      note="The shipped wording comes back on this site's offer pages. Other sites are not affected."
      @confirm="resetToDefaults"
    >
      Discard all <strong>{{ overriddenCount }}</strong> changed field<span v-if="overriddenCount !== 1">s</span>
      on <strong>{{ site?.name ?? 'this site' }}</strong>?
    </ConfirmDeleteDialog>
  </div>
</template>
