<script setup lang="ts">
import { computed, ref } from 'vue'
import Popover from 'primevue/popover'
import Button from 'primevue/button'
import type { DeviceProfile } from '@shared/types/deviceProfile'

/**
 * What a signup came FROM, for the cell beside the country.
 *
 * The country answers where somebody subscribed; this answers what they
 * subscribed on. Together they are how an operator reads a list of a thousand
 * addresses and tells a real phone in Poland from a headless browser in a
 * datacentre — which is why the two columns sit next to each other and are
 * rendered by two small components rather than one big template repeated on
 * the Newsletter and Users screens.
 *
 * ── Why a summary plus a popover, and not a tooltip ─────────────────────────
 *
 * There are up to sixteen facts here. A tooltip holding sixteen lines is a
 * wall that appears on hover and vanishes on the way to reading it, and it
 * cannot be selected — and the first thing anybody does with a User-Agent is
 * copy it. So the cell shows the one line that is read DOWN the list
 * ("Mobile · iOS 17.4 · Safari 17", built on the server so the list, the
 * popover and the CSV export cannot word it three ways), and everything else
 * is one click away in a panel that stays open.
 *
 * ── Absence is a real state and is shown as one ─────────────────────────────
 *
 * `null` means nothing was recorded — a row written before the column existed,
 * a visitor with JavaScript off, a direct API call. It renders as a dash, not
 * as an empty table, because "we never asked" and "we asked and learned
 * nothing" are different facts and only the first one is true here.
 */
const props = defineProps<{
  /** The stored profile, or null when nothing was recorded. */
  device: DeviceProfile | null
  /** The server-built one-liner. Empty when the profile holds nothing nameable. */
  summary: string
}>()

const panel = ref<InstanceType<typeof Popover> | null>(null)

function toggle(event: Event): void {
  panel.value?.toggle(event)
}

/** A bot is worth seeing at a glance — it is the reason to read this column. */
const isBot = computed(() => props.device?.type === 'bot')

/**
 * Every fact worth printing, in reading order, already formatted.
 *
 * Built here rather than in the template so the "is there anything to show"
 * test is the length of this list, and a field that is absent simply never
 * becomes a row — no empty labels, no dashes standing in for values.
 */
const rows = computed<{ label: string; value: string; mono?: boolean }[]>(() => {
  const d = props.device

  if (d === null) {
    return []
  }

  const out: { label: string; value: string; mono?: boolean }[] = []
  const add = (label: string, value: string | number | undefined | null, mono = false): void => {
    if (value !== undefined && value !== null && String(value) !== '') {
      out.push({ label, value: String(value), mono })
    }
  }

  add('Device', d.type)
  add('Operating system', d.os)
  add('Browser', d.browser)
  add('Platform', d.platform)
  add('Model', d.model)
  add('Screen', d.screen)
  add('Window', d.viewport)
  add('Pixel ratio', d.pixel_ratio)
  // Zero is a REAL answer here — it is what says "no touchscreen", and the one
  // thing that catches an iPad reporting itself as a Mac. `add` tests for
  // empty string, not falsiness, so it survives.
  add('Touch points', d.touch_points)
  add('CPU cores', d.cpu_cores)
  add('Memory', d.memory_gb === undefined ? undefined : `${d.memory_gb} GB`)
  add('Languages', d.languages?.join(', '))
  add('Timezone', d.timezone)
  add('Colour scheme', d.color_scheme)
  add('Reduced motion', d.reduced_motion === undefined ? undefined : d.reduced_motion ? 'Yes' : 'No')

  if (d.connection) {
    const c = d.connection
    const parts = [
      c.type,
      c.downlink === undefined ? null : `${c.downlink} Mbps`,
      c.rtt === undefined ? null : `${c.rtt} ms`,
      c.save_data ? 'data saver' : null,
    ].filter((p): p is string => p !== null && p !== undefined)

    add('Connection', parts.join(' · '))
  }

  // Origin and path only — the query string is stripped on the server, before
  // it is ever stored. See App\Support\DeviceProfile.
  add('Came from', d.referrer, true)
  add('User agent', d.user_agent, true)

  return out
})
</script>

<template>
  <div v-if="device !== null && (summary !== '' || rows.length > 0)" class="flex items-center gap-1">
    <span
      class="truncate text-xs"
      :class="isBot ? 'font-medium text-amber-600' : 'text-gray-700'"
      :title="summary"
    >
      {{ summary || 'Unknown device' }}
    </span>
    <Button
      icon="pi pi-info-circle"
      text
      rounded
      size="small"
      severity="secondary"
      aria-label="Show every device detail"
      class="!h-6 !w-6 shrink-0"
      @click="toggle"
    />

    <Popover ref="panel">
      <!-- Scrolled rather than clipped: a User-Agent is long by nature, and
           the panel must not grow past the viewport on a laptop. -->
      <div class="max-h-96 w-80 overflow-auto">
        <p class="mb-2 text-xs font-semibold text-gray-800">Device &amp; browser</p>
        <dl class="space-y-1.5">
          <div v-for="row in rows" :key="row.label" class="grid grid-cols-[7.5rem_1fr] gap-2">
            <dt class="text-xs text-gray-500">{{ row.label }}</dt>
            <!-- `break-all` on the mono rows: a 400-character User-Agent has no
                 spaces to wrap at, so without it the panel grows sideways. -->
            <dd
              class="text-xs text-gray-800"
              :class="row.mono ? 'break-all font-mono text-[11px]' : ''"
            >
              {{ row.value }}
            </dd>
          </div>
        </dl>
        <p class="mt-3 border-t border-gray-100 pt-2 text-[11px] leading-relaxed text-gray-400">
          Reported by the browser at signup. Not verified, and not an identifier — nothing is
          authorised or rate-limited on it.
        </p>
      </div>
    </Popover>
  </div>
  <span v-else class="text-gray-300">—</span>
</template>
