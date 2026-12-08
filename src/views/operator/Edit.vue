<script setup lang="ts">
/**
 * Operator — the parent brand every site in this network is run by.
 *
 * ONE row for the whole platform. Per-site branding is untouched and still
 * edited per site: the header, the sender name and address, and {{site_name}}
 * in the body all still name the brand somebody actually subscribed to. What
 * this screen owns is the company behind them, and the single domain every
 * verify link resolves on.
 *
 * The per-site override of the operated-by line is deliberately NOT here. It
 * belongs to the site, so it is a field on Sites → Edit.
 */
import { reactive, ref, onMounted, computed } from 'vue'
import InputText from 'primevue/inputtext'
import Textarea from 'primevue/textarea'
import ToggleSwitch from 'primevue/toggleswitch'
import Button from 'primevue/button'
import Message from 'primevue/message'
import { useToast } from 'primevue/usetoast'
import axios from 'axios'
import { getOperator, updateOperator } from '@/api/operator'
import type { OperatorSetting } from '@shared/types/operatorSetting'
import type { ErrorResponse } from '@shared/types/api'

const toast = useToast()

/*
 * Placeholder names rendered as literal text.
 *
 * Not written inline: Vue ends an interpolation at the first `}}`, so
 * `{{ '{{operator_name}}' }}` would parse as `'{{operator_name` and not
 * compile. The same reason VerifyEmail.vue keeps its list in the script block.
 */
const tokens = {
  name: '{{operator_name}}',
  domain: '{{operator_domain}}',
  address: '{{operator_address}}',
  line: '{{operator_line}}',
  siteName: '{{site_name}}',
}

const loading = ref(true)
const saving = ref(false)
const operator = ref<OperatorSetting | null>(null)
const fieldErrors = reactive<Record<string, string>>({})

const form = reactive({
  operator_name: '',
  operator_domain: '',
  operator_address: '',
  operator_line_enabled: true,
})

/** What the identity line in email will look like with what is in the form. */
const addressPreview = computed(() => {
  const address = form.operator_address.trim()
  const name = form.operator_name.trim() || 'Winpalack'
  return address === '' ? name : `${name}, ${address}`
})

/** The verify URL shape, with the token stood in for. */
const verifyPreview = computed(() => {
  const domain = form.operator_domain.trim().replace(/^https?:\/\//i, '').split('/')[0]
  return `https://${domain || 'winpalack.com'}/verify/{token}`
})

function hydrate(row: OperatorSetting): void {
  operator.value = row
  form.operator_name = row.operator_name
  form.operator_domain = row.operator_domain
  form.operator_address = row.operator_address
  form.operator_line_enabled = row.operator_line_enabled
}

async function load(): Promise<void> {
  loading.value = true
  try {
    // The backend materialises the row with defaults on first access, so this
    // never 404s and there is nothing to "create".
    hydrate((await getOperator()).data)
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not load the operator settings.', life: 4000 })
  } finally {
    loading.value = false
  }
}

async function save(): Promise<void> {
  saving.value = true
  Object.keys(fieldErrors).forEach((key) => delete fieldErrors[key])

  try {
    hydrate(
      (
        await updateOperator({
          operator_name: form.operator_name.trim(),
          operator_domain: form.operator_domain.trim(),
          // Empty means "no address yet", which renders as nothing rather than
          // as an invented one. Null, not '', so the column reads as unset.
          operator_address: form.operator_address.trim() || null,
          operator_line_enabled: form.operator_line_enabled,
        })
      ).data,
    )
    toast.add({ severity: 'success', summary: 'Saved', detail: 'Every verify email now uses these details.', life: 3000 })
  } catch (error) {
    if (axios.isAxiosError<ErrorResponse>(error) && error.response?.status === 422) {
      const errors = error.response.data.errors ?? {}
      Object.entries(errors).forEach(([key, messages]) => {
        fieldErrors[key] = messages[0] ?? 'Invalid value'
      })
      return
    }
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not save.', life: 4000 })
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="max-w-3xl space-y-5">
    <section>
      <h2 class="text-xl font-semibold text-indigo-500">Operator</h2>
      <p class="mt-1 text-sm text-gray-500">
        The parent brand behind every site. Used by the Verify Email template through
        <code class="font-mono">{{ tokens.name }}</code>,
        <code class="font-mono">{{ tokens.domain }}</code>,
        <code class="font-mono">{{ tokens.address }}</code> and
        <code class="font-mono">{{ tokens.line }}</code> — and it is the domain every verify link
        points at. Per-site branding (header, sender, site name in the body) is
        unaffected and stays on each site's own template.
      </p>
    </section>

    <div v-if="loading" class="rounded-xl border border-gray-200 bg-white p-6 text-sm text-gray-400">
      Loading…
    </div>

    <form v-else class="space-y-5 rounded-xl border border-gray-200 bg-white p-6 shadow-sm" @submit.prevent="save">
      <div>
        <label class="mb-1 block text-sm font-medium text-gray-700">
          Operator name <span class="text-red-500">*</span>
        </label>
        <InputText v-model="form.operator_name" fluid placeholder="Winpalack" />
        <p v-if="fieldErrors.operator_name" class="mt-1 text-xs text-red-600">{{ fieldErrors.operator_name }}</p>
        <p v-else class="mt-1 text-xs text-gray-500">
          The company name subscribers see in the network line and the copyright line.
        </p>
      </div>

      <div>
        <label class="mb-1 block text-sm font-medium text-gray-700">
          Operator domain <span class="text-red-500">*</span>
        </label>
        <InputText v-model="form.operator_domain" fluid placeholder="winpalack.com" />
        <p v-if="fieldErrors.operator_domain" class="mt-1 text-xs text-red-600">{{ fieldErrors.operator_domain }}</p>
        <p v-else class="mt-1 text-xs text-gray-500">
          Domain only — no <span class="font-mono">https://</span> and no path. Every verify link
          in every site's email resolves here:
          <code class="font-mono">{{ verifyPreview }}</code>. Changing it changes where
          <strong>new</strong> emails point; links already sent keep working on the domain they
          were sent from.
        </p>
      </div>

      <div>
        <label class="mb-1 block text-sm font-medium text-gray-700">Postal address</label>
        <Textarea v-model="form.operator_address" fluid rows="2" auto-resize
          placeholder="Flat 4, 12 Example Road, London, W1A 1AA, United Kingdom" />
        <p v-if="fieldErrors.operator_address" class="mt-1 text-xs text-red-600">{{ fieldErrors.operator_address }}</p>
        <p v-else class="mt-1 text-xs text-gray-500">
          The real postal address, for the identity line every bulk email is required to carry.
          The footer renders <code class="font-mono">{{ addressPreview }}</code>.
        </p>
      </div>

      <Message v-if="form.operator_address.trim() === ''" severity="warn" :closable="false">
        No postal address is set, so the footer shows the operator name alone. The templates used
        to carry a made-up <span class="font-mono">123 Example Street, City 00000, Country</span>,
        which has been removed — fill in the real address here and every site's email picks it up.
      </Message>

      <label class="flex items-start justify-between gap-4 rounded-lg border border-gray-200 p-3">
        <span>
          <span class="block text-sm font-medium text-gray-900">Show operated-by line</span>
          <span class="block text-xs text-gray-500">
            Adds
            <span class="font-mono">“{{ tokens.siteName }} is operated by {{ form.operator_name.trim() || 'Winpalack' }}.”</span>
            to the footer of every site's verify email. A site can pin this on or off for itself
            on its own edit form; sites left on <strong>Inherit</strong> follow this switch.
          </span>
        </span>
        <ToggleSwitch class="shrink-0" v-model="form.operator_line_enabled" />
      </label>

      <div class="flex justify-end gap-2 border-t border-gray-100 pt-4">
        <Button label="Save" type="submit" :loading="saving" />
      </div>
    </form>
  </div>
</template>
