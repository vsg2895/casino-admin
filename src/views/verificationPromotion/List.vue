<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import Button from 'primevue/button'
import Tag from 'primevue/tag'
import Message from 'primevue/message'
import { useToast } from 'primevue/usetoast'
import axios from 'axios'
import * as api from '@/api/verificationPromotion'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import type { VerificationPromotionEmail } from '@shared/types/verificationPromotionEmail'

/**
 * Promotion after verification — the campaigns.
 *
 * This section was a SINGLE form until 2026-12-28: one template, one delay, one
 * on/off switch for the whole network. It is a list now so a campaign can be
 * written per country and per free-spin type, which is what the bonus-template
 * section already allowed.
 *
 * ── WHAT AN OPERATOR HAS TO BE ABLE TO SEE HERE ───────────────────────────
 *
 * Not "which campaigns exist" — that is easy. It is WHICH ONE A GIVEN PERSON
 * GETS, and that is decided by two things this table therefore prints beside
 * every row: the targeting, and the delay. The selector reads campaigns sharing
 * a delay and picks the most specific targeting; two rows with the same delay
 * and the same targeting mean one of them silently never sends, which is what
 * the overlap warning is for.
 *
 * Oldest first, matching the API — the first row is the fallback that existed
 * before there were many, and it is also the selector's own tie-break.
 */

const router = useRouter()
const toast = useToast()

const items = ref<VerificationPromotionEmail[]>([])
const loading = ref(false)
const busyId = ref<number | null>(null)
const deleting = ref<VerificationPromotionEmail | null>(null)

/** Any live campaign at all? With none, nothing in this section sends. */
const anyActive = computed(() => items.value.some((t) => t.active))

async function reload(): Promise<void> {
  loading.value = true
  try {
    items.value = await api.listVerificationPromotions()
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not load the campaigns.', life: 4000 })
  } finally {
    loading.value = false
  }
}

/**
 * "Germany, Norway" · "Europe" · "Everywhere" · "Default".
 *
 * The two pseudo-rows are named as what they MEAN rather than by their row
 * name, because "Worldwide" in a list of countries reads as a country.
 */
function targeting(t: VerificationPromotionEmail): string {
  if (t.default_country) return 'Default — anyone not claimed first'

  const names = (t.countries ?? []).map((c) => {
    if (c.slug === 'worldwide') return 'Everywhere'
    if (c.slug === 'europe') return 'All of Europe'
    return c.name
  })

  return names.length > 0 ? names.join(', ') : 'No countries — this campaign reaches nobody'
}

/**
 * The free-spin half of "Who it reaches": "100 free spins" · "Any free spins
 * signup" · "No free-spin targeting".
 *
 * The last of those used to read "No free spin signup", which stated the
 * reader rather than the campaign and said the wrong thing about both. An
 * unticked campaign is not aimed at people WITHOUT a signup — it is aimed at
 * everyone, and simply loses the free-spin readers to any campaign in the same
 * country tier that names their kind (see matchesFreeSpinsType, which returns
 * true for all comers when the flag is off). Two campaigns both showing "No
 * free spin signup" therefore looked like a pair that between them covered
 * nobody with spins, when in fact either of them covers everybody.
 */
function freeSpins(t: VerificationPromotionEmail): string {
  if (!t.for_free_spin_offer) return 'No free-spin targeting'

  return t.all_free_spins_types ? 'Any free spins signup' : (t.free_spins_type ?? 'One type')
}

function delay(t: VerificationPromotionEmail): string {
  const m = t.delay_minutes

  if (m === 0) return 'immediately'
  if (m < 60) return `${m} min`
  if (m % 60 === 0 && m < 1440) return `${m / 60} h`

  return `${Math.round((m / 1440) * 10) / 10} d`
}

async function toggle(row: VerificationPromotionEmail): Promise<void> {
  busyId.value = row.id
  try {
    const updated = row.active
      ? await api.pauseVerificationPromotionTemplate(row.id)
      : await api.activateVerificationPromotionTemplate(row.id)

    toast.add({
      severity: 'success',
      summary: updated.active ? 'Live' : 'Paused',
      // Activation is the moment the backfill line is stamped, and that is the
      // one consequence worth saying out loud: it decides who is eligible.
      detail: updated.active
        ? `“${updated.name}” is sending. Only people who become due from now on receive it.`
        : `“${updated.name}” is paused.`,
      life: 5000,
    })
    await reload()
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not change that campaign.', life: 4000 })
  } finally {
    busyId.value = null
  }
}

async function duplicate(row: VerificationPromotionEmail): Promise<void> {
  busyId.value = row.id
  try {
    const copy = await api.duplicateVerificationPromotionTemplate(row.id)
    toast.add({ severity: 'success', summary: 'Duplicated', detail: `Created “${copy.name}”, paused.`, life: 3500 })
    await router.push({ name: 'promotion-after-verification-edit', params: { id: copy.id } })
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not duplicate that campaign.', life: 4000 })
  } finally {
    busyId.value = null
  }
}

async function confirmDelete(): Promise<void> {
  const row = deleting.value
  if (!row) return

  try {
    const { message } = await api.deleteVerificationPromotionTemplate(row.id)
    toast.add({ severity: 'success', summary: 'Deleted', detail: message, life: 5000 })
    deleting.value = null
    await reload()
  } catch (e: unknown) {
    // 409 on the last remaining campaign: deleting it would not leave the
    // feature empty, it would mint a blank replacement. The server explains.
    const data = axios.isAxiosError(e) ? (e.response?.data as { message?: string } | undefined) : undefined
    toast.add({
      severity: 'error',
      summary: 'Cannot delete',
      detail: data?.message ?? 'Could not delete that campaign.',
      life: 9000,
    })
    deleting.value = null
  }
}

onMounted(() => {
  void reload()
})
</script>

<template>
  <div>
    <div class="mb-4 flex items-center justify-between gap-4">
      <div>
        <h1 class="text-xl font-semibold text-gray-900">Promotion after verification</h1>
        <p class="mt-1 text-sm text-gray-500">
          One email after somebody confirms their address. Each campaign is aimed at a set of countries and, if you
          want, at the kind of free spin offer they signed up through — the most specific match wins.
        </p>
      </div>
      <Button
        label="New campaign"
        icon="pi pi-plus"
        @click="router.push({ name: 'promotion-after-verification-create' })"
      />
    </div>

    <!-- The failure mode worth naming: every campaign paused looks exactly like
         a feature that is working quietly. -->
    <Message v-if="!loading && items.length > 0 && !anyActive" severity="warn" :closable="false" class="mb-4">
      Every campaign is paused, so nothing is sent after a verification.
    </Message>

    <DataTable :value="items" :loading="loading" data-key="id" striped-rows class="text-sm">
      <template #empty>
        <p class="py-6 text-center text-sm text-gray-500">No campaigns yet.</p>
      </template>

      <Column header="Campaign" :style="{ width: '260px' }">
        <template #body="{ data }: { data: VerificationPromotionEmail }">
          <RouterLink
            :to="{ name: 'promotion-after-verification-edit', params: { id: data.id } }"
            class="font-medium text-emerald-700 hover:underline"
          >
            {{ data.name }}
          </RouterLink>
          <!-- Two campaigns aimed at the same people: one of them silently
               never sends, and nothing else on this screen would show it. -->
          <span
            v-if="data.overlaps_with"
            class="mt-0.5 block text-[11px] text-amber-700"
            v-tooltip.top="'Only one of the two will ever send — the older one wins'"
          >
            same audience as “{{ data.overlaps_with }}”
          </span>
        </template>
      </Column>

      <Column header="Who it reaches" :style="{ width: '280px' }">
        <template #body="{ data }: { data: VerificationPromotionEmail }">
          <span class="block text-gray-900">{{ targeting(data) }}</span>
          <span class="block text-xs text-gray-500">{{ freeSpins(data) }}</span>
        </template>
      </Column>

      <Column header="Delay" :style="{ width: '90px' }">
        <template #body="{ data }: { data: VerificationPromotionEmail }">
          <span class="tabular-nums text-gray-700">{{ delay(data) }}</span>
        </template>
      </Column>

      <Column header="Status" :style="{ width: '150px' }">
        <template #body="{ data }: { data: VerificationPromotionEmail }">
          <Tag :severity="data.active ? 'success' : 'secondary'" :value="data.active ? 'Live' : 'Paused'" />
          <!-- The backfill line, where it is decided. An operator who does not
               know it exists cannot explain why a campaign mailed nobody. -->
          <span v-if="data.include_existing" class="mt-0.5 block text-[11px] text-gray-500">
            includes the existing list
          </span>
          <span v-else-if="data.activated_at" class="mt-0.5 block text-[11px] text-gray-500">
            only people due since it started
          </span>
        </template>
      </Column>

      <Column header="Actions" :style="{ width: '170px' }">
        <template #body="{ data }: { data: VerificationPromotionEmail }">
          <div class="flex gap-1">
            <Button
              :icon="data.active ? 'pi pi-pause' : 'pi pi-play'"
              text
              rounded
              :loading="busyId === data.id"
              :aria-label="data.active ? 'Pause' : 'Activate'"
              v-tooltip.top="data.active ? 'Pause' : 'Activate'"
              @click="toggle(data)"
            />
            <Button
              icon="pi pi-copy"
              text
              rounded
              :loading="busyId === data.id"
              aria-label="Duplicate"
              v-tooltip.top="'Duplicate, paused'"
              @click="duplicate(data)"
            />
            <Button
              icon="pi pi-pencil"
              text
              rounded
              aria-label="Edit"
              v-tooltip.top="'Edit'"
              @click="router.push({ name: 'promotion-after-verification-edit', params: { id: data.id } })"
            />
            <Button
              icon="pi pi-trash"
              text
              rounded
              severity="danger"
              aria-label="Delete"
              v-tooltip.top="'Delete'"
              @click="deleting = data"
            />
          </div>
        </template>
      </Column>
    </DataTable>

    <ConfirmDeleteDialog
      :visible="deleting !== null"
      header="Delete campaign"
      note="The send history is kept — it records what was sent, not which campaign sent it."
      @update:visible="deleting = null"
      @confirm="confirmDelete"
    >
      <p>Delete <strong>{{ deleting?.name }}</strong>?</p>
    </ConfirmDeleteDialog>
  </div>
</template>
