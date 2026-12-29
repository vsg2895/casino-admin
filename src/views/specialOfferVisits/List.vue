<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import DeviceCell from '@/components/DeviceCell.vue'
import Select from 'primevue/select'
import InputText from 'primevue/inputtext'
import InputNumber from 'primevue/inputnumber'
import DatePicker from 'primevue/datepicker'
import Button from 'primevue/button'
import Tag from 'primevue/tag'
import ToggleSwitch from 'primevue/toggleswitch'
import Paginator, { type PageState } from 'primevue/paginator'
import { useToast } from 'primevue/usetoast'
import RecordCount from '@/components/RecordCount.vue'
import VisitDetailDialog from './VisitDetailDialog.vue'
import { countryFlag, countryName } from '@/utils/country'
import { IP_TYPE_OPTIONS } from './labels'
import { useSitesStore } from '@/stores/sitesStore'
import { pageWindow, pagerMeta } from '@/utils/pagination'
import SelectButton from 'primevue/selectbutton'
import {
  countSpecialOfferVisitors,
  countSpecialOfferVisits,
  getSpecialOfferVisit,
  listSpecialOfferVisitors,
  listSpecialOfferVisits,
  resolveSpecialOfferVisitGeo,
  specialOfferVisitStats,
} from '@/api/specialOfferVisits'
import { listSpecialOffers } from '@/api/specialOffers'
import { listCasinos } from '@/api/casinos'
import type {
  SpecialOfferVisit,
  SpecialOfferVisitDeviceType,
  SpecialOfferVisitFilters,
  SpecialOfferVisitStats,
  SpecialOfferVisitor,
  VisitIpType,
} from '@shared/types/specialOfferVisit'

const toast = useToast()
const sitesStore = useSitesStore()

const items = ref<SpecialOfferVisit[]>([])
const selected = ref<SpecialOfferVisit[]>([])
const loading = ref(false)
const resolving = ref(false)

const first = ref(0)
const perPage = ref(50)
const total = ref(0)
/** The REAL total, from /count. Never the paginator's estimate. */
const recordTotal = ref<number | null>(null)

const stats = ref<SpecialOfferVisitStats | null>(null)

/*
 * WHICH QUESTION THE TABLE IS ANSWERING.
 *
 * `visits` is what this screen has always shown: one row per session, the
 * audit record of what arrived. `visitors` folds those rows onto ONE PER
 * ADDRESS — "my real unique clients" — with everything that address ever did
 * on a single line.
 *
 * They share the whole filter bar, so switching the view never changes which
 * traffic is being described, only how it is grouped.
 */
const view = ref<'visits' | 'visitors'>('visits')

// NOT `as const`: PrimeVue's `options` prop takes a mutable array, and a
// readonly tuple is a type error there rather than a stricter version of one.
const VIEW_OPTIONS: Array<{ value: 'visits' | 'visitors'; label: string }> = [
  { value: 'visits', label: 'Visits' },
  { value: 'visitors', label: 'Unique clients' },
]

const visitors = ref<SpecialOfferVisitor[]>([])
const visitorFirst = ref(0)
const visitorTotal = ref(0)
/** The real total, from its own endpoint — never the pager's estimate. */
const visitorRecordTotal = ref<number | null>(null)

/**
 * DESKTOP / MOBILE / TABLET, plus the bucket for a request that carried no
 * user-agent at all.
 *
 * `unknown` is offered rather than hidden: it is usually something automated
 * that got past the bot check, and an operator comparing their traffic against
 * an affiliate programme's needs to see it rather than have it quietly filed
 * as a desktop.
 */
const DEVICE_OPTIONS: Array<{ value: SpecialOfferVisitDeviceType; label: string }> = [
  { value: 'desktop', label: 'Desktop' },
  { value: 'mobile', label: 'Mobile' },
  { value: 'tablet', label: 'Tablet' },
  { value: 'unknown', label: 'Unknown' },
]

/**
 * WHAT EVERY TILE MEANS, in one place.
 *
 * These numbers are close cousins and three of them are routinely misread —
 * visits against opens against unique addresses — so each tile carries its
 * own explanation on hover instead of relying on a reader to remember which
 * is which. Written as sentences rather than labels: the whole problem is
 * that the labels are not self-explanatory.
 */
const TIPS = {
  window:
    'Big number: SESSIONS. Two hits on the same offer from the same address within 30 minutes count as one. '
    + 'Opens: every page open, reloads included — always the larger figure. '
    + 'Unique: how many different addresses. The windows overlap, so they do not add up to the total.',
  total:
    'Everything currently held, NOT all time: visits are pruned nightly after 30 days, '
    + 'so this and the 30-day tile normally agree.',
  vpn:
    'Share of visits whose OWN address — the one the site reported about the browser — '
    + 'is flagged by the IP intelligence provider as a proxy, VPN or hosting range. '
    + 'It no longer counts our own Cloudflare hop, which is why it is far below the 95% it used to read.',
  clicksWindow: 'How many times the Claim button was pressed. Summed: one session can press it more than once.',
  clickRate:
    'Sessions that pressed Claim, over sessions recorded. Counted on SESSIONS, so a double tap cannot push it past 100%. '
    + 'It is lower than an affiliate programme reports if Claim buttons on list pages are not tracked.',
  devices: 'What they browsed on. The four buckets add up to the visit total; click one to filter the whole screen by it.',
  countries:
    'One country per visit — the country of that visit\'s own address. '
    + 'People counts different addresses, Visits counts sessions, Opens counts page opens.',
} as const

const detailVisible = ref(false)
const detailVisit = ref<SpecialOfferVisit | null>(null)

const offers = ref<Array<{ id: number; title: string }>>([])
const casinos = ref<Array<{ id: number; name: string }>>([])

// Draft vs applied: typing in a filter must not refetch on every keystroke,
// and the badge must describe the rows actually shown.
const draft = ref<SpecialOfferVisitFilters>({})
const applied = ref<SpecialOfferVisitFilters>({})

const dateFrom = ref<Date | null>(null)
const dateTo = ref<Date | null>(null)

/**
 * The draft as it would actually be SENT — the filter inputs plus the two date
 * pickers, which are their own refs because a DatePicker v-models a `Date` and
 * the API takes a `YYYY-MM-DD` string.
 *
 * Everything that decides whether Apply is enabled, and everything Apply then
 * sends, reads THIS. Folding the dates in only inside `applyFilters()` is what
 * made a date-only filter unappliable: `isDirty` compared `draft` with
 * `applied`, the dates were in neither, so picking From and To changed nothing
 * it could see and the button stayed disabled for the one filter an operator
 * reaches for first.
 */
const draftQuery = computed<SpecialOfferVisitFilters>(() => ({
  ...draft.value,
  date_from: isoDay(dateFrom.value),
  date_to: isoDay(dateTo.value),
}))

/*
 * `JSON.stringify` drops `undefined` values, so an untouched picker compares
 * equal to an absent key rather than reading as a change.
 */
const isDirty = computed(() => JSON.stringify(draftQuery.value) !== JSON.stringify(applied.value))

/*
 * The toggle IS `min_opens: 2`, so once a threshold is typed it can only
 * weaken it or do nothing. Disabling it beats letting an operator set two
 * controls that quietly disagree — the backend takes the larger of the two
 * either way.
 */
const thresholdCoversRepeat = computed(() => (draft.value.min_opens ?? 0) >= 2)

const siteOptions = computed(() =>
  sitesStore.sites.map((s) => ({ value: s.id, label: s.name })),
)

/**
 * A percentage with ONE DECIMAL, always.
 *
 * The API already rounds to one place; this keeps the trailing `.0` so a row
 * of tiles lines up and so "0.0%" reads as a measured zero rather than as a
 * value that failed to load. It used to be an integer on both sides, which
 * printed every real conversion on this screen — fractions of a percent — as a
 * flat `0` beside a non-zero count.
 */
function percent(value: number): string {
  return Number.isFinite(value) ? value.toFixed(1) : '0.0'
}

/**
 * How many countries the breakdown shows before the "show all" toggle.
 *
 * The API returns up to fifty. Twelve covers the shape of the traffic at a
 * glance; the rest is one click away rather than a wall of rows above the
 * filters.
 */
const COUNTRY_PREVIEW = 12

const showAllCountries = ref(false)

const visibleCountries = computed(() =>
  showAllCountries.value
    ? (stats.value?.top_countries ?? [])
    : (stats.value?.top_countries ?? []).slice(0, COUNTRY_PREVIEW),
)

const hiddenCountryCount = computed(() =>
  Math.max(0, (stats.value?.top_countries.length ?? 0) - COUNTRY_PREVIEW),
)

function isoDay(d: Date | null): string | undefined {
  if (!d) return undefined
  // Local calendar day, not UTC: an operator filtering "today" means their
  // today, and toISOString() would shift it for anyone east or west of UTC.
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function formatDateTime(iso: string | null | undefined): string {
  return iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '—'
}

async function copyIp(ip: string | null): Promise<void> {
  if (!ip) return
  try {
    await navigator.clipboard.writeText(ip)
    toast.add({ severity: 'success', summary: 'Copied', detail: ip, life: 2000 })
  } catch {
    toast.add({ severity: 'warn', summary: 'Could not copy', life: 2000 })
  }
}

/**
 * The tiles plus whichever table is on screen.
 *
 * The STATS are fetched whatever the view, because they describe the filtered
 * set rather than the table — switching between Visits and Unique clients must
 * not make the headline numbers flicker or reload.
 *
 * Only the ACTIVE table is fetched. Loading both would double every request on
 * a screen whose heaviest query is the one nobody is looking at.
 */
async function reload(): Promise<void> {
  loading.value = true
  try {
    const filters = applied.value

    const statsPromise = specialOfferVisitStats(filters).catch(() => null)

    if (view.value === 'visitors') {
      await loadVisitors(filters)
    } else {
      await loadVisits(filters)
    }

    stats.value = await statsPromise
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to load visitor records.', life: 4000 })
  } finally {
    loading.value = false
  }
}

async function loadVisits(filters: SpecialOfferVisitFilters): Promise<void> {
  const page = Math.floor(first.value / perPage.value) + 1

  const [res, count] = await Promise.all([
    listSpecialOfferVisits({ page, per_page: perPage.value, ...filters }),
    // Never fatal: the badge falls back to "—" and the pager steps on.
    countSpecialOfferVisits(filters).catch(() => null),
  ])

  items.value = res.data
  total.value = pagerMeta(pageWindow(res), count).total
  perPage.value = res.meta.per_page
  recordTotal.value = count
}

/**
 * The client list. Hand-paged rather than simple-paginated, because the query
 * is grouped — see listSpecialOfferVisitors.
 *
 * The pager is sized from the /count call when it answers, and otherwise from
 * `has_more`: one page further than the one in hand, so an operator can still
 * step forward when the count fails rather than being stuck on page one.
 */
async function loadVisitors(filters: SpecialOfferVisitFilters): Promise<void> {
  const page = Math.floor(visitorFirst.value / perPage.value) + 1

  const [res, count] = await Promise.all([
    listSpecialOfferVisitors({ page, per_page: perPage.value, ...filters }),
    countSpecialOfferVisitors(filters).catch(() => null),
  ])

  visitors.value = res.data
  visitorRecordTotal.value = count
  visitorTotal.value =
    count ?? visitorFirst.value + res.data.length + (res.meta.has_more ? perPage.value : 0)
}

/** Switching the view resets to page one: the two tables page independently. */
function onViewChange(): void {
  first.value = 0
  visitorFirst.value = 0
  void reload()
}

/** Click a device in the breakdown to filter the whole screen by it. */
function filterByDevice(device: string): void {
  const next = device === 'unknown' || ['desktop', 'mobile', 'tablet'].includes(device) ? device : undefined
  draft.value.device_type = draft.value.device_type === next ? undefined : (next as never)
  applyFilters()
}

function applyFilters(): void {
  // One source for "what the filters currently say" — see draftQuery.
  applied.value = { ...draftQuery.value }
  // BOTH pagers: the two tables page independently, and a narrowed filter can
  // leave either of them pointing past the end of its own result set.
  first.value = 0
  visitorFirst.value = 0
  void reload()
}

function resetFilters(): void {
  draft.value = {}
  applied.value = {}
  dateFrom.value = null
  dateTo.value = null
  first.value = 0
  visitorFirst.value = 0
  void reload()
}

function onPage(state: PageState): void {
  if (view.value === 'visitors') {
    visitorFirst.value = state.first
  } else {
    first.value = state.first
  }
  perPage.value = state.rows
  void reload()
}

async function openDetail(visit: SpecialOfferVisit): Promise<void> {
  // Refetched rather than reused: the list response omits headers_raw and
  // geo_raw, so the row in hand cannot fill the dialog.
  try {
    const res = await getSpecialOfferVisit(visit.id)
    detailVisit.value = res.data
    detailVisible.value = true
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Failed to load the visit.', life: 4000 })
  }
}

async function reResolve(): Promise<void> {
  if (selected.value.length === 0) return
  resolving.value = true
  try {
    const queued = await resolveSpecialOfferVisitGeo(selected.value.map((v) => v.id))
    toast.add({
      severity: 'success',
      summary: 'Queued',
      // Says "queued", not "resolved": the work happens on the `low` queue and
      // the numbers here will not change until a worker picks it up.
      detail: `${queued} visit(s) queued for a fresh lookup. Results appear once the queue runs.`,
      life: 5000,
    })
    selected.value = []
  } catch {
    toast.add({ severity: 'error', summary: 'Error', detail: 'Could not queue the lookup.', life: 4000 })
  } finally {
    resolving.value = false
  }
}

onMounted(async () => {
  await Promise.all([
    sitesStore.sites.length ? Promise.resolve() : sitesStore.fetchSites(),
    listSpecialOffers()
      .then((r) => { offers.value = r.data.map((o) => ({ id: o.id, title: o.title })) })
      .catch(() => { offers.value = [] }),
    listCasinos()
      .then((r) => { casinos.value = r.data.map((c) => ({ id: c.id, name: c.name })) })
      .catch(() => { casinos.value = [] }),
  ])
  await reload()
})
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold text-gray-900">Special Offers Visitors Ip Info</h2>
        <p class="mt-0.5 text-sm text-gray-500">
          Addresses recorded on Special Offer pages, with their provenance. Read-only.
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <RecordCount label="Total visits" :total="recordTotal" :loading="loading" />
        <Button
          label="Re-resolve geo"
          icon="pi pi-refresh"
          size="small"
          outlined
          :disabled="selected.length === 0"
          :loading="resolving"
          @click="reResolve"
        />
      </div>
    </div>

    <!-- Stat tiles. Each number comes from /stats under the SAME filters as
         the table, so the tiles and the rows always describe one set. -->
    <div v-if="stats" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <!-- Each window shows VISITS big, with PAGE OPENS and DISTINCT ADDRESSES
           under it. Three different questions: how many sessions, how many
           times the pages were actually opened, and how many different people.
           Opens is always the largest — a reload inside the 30-minute window
           reuses the session instead of starting one — and it is the number
           that was missing when this screen looked like it under-reported.
           They do not sum across windows: one address seen last month and
           again today is counted in both. -->
      <div v-tooltip.bottom="TIPS.window" class="cursor-help rounded-lg border border-gray-200 bg-white p-3">
        <p class="text-xs text-gray-500">Today</p>
        <p class="text-xl font-semibold tabular-nums">{{ stats.visits_today.toLocaleString() }}</p>
        <p class="text-xs text-gray-400 tabular-nums">
          <span v-if="stats.opens_today != null">{{ stats.opens_today.toLocaleString() }} opens · </span>{{ (stats.unique_ips_today ?? 0).toLocaleString() }} unique
        </p>
      </div>
      <div v-tooltip.bottom="TIPS.window" class="cursor-help rounded-lg border border-gray-200 bg-white p-3">
        <p class="text-xs text-gray-500">Last 7 days</p>
        <p class="text-xl font-semibold tabular-nums">{{ stats.visits_7d.toLocaleString() }}</p>
        <p class="text-xs text-gray-400 tabular-nums">
          <span v-if="stats.opens_7d != null">{{ stats.opens_7d.toLocaleString() }} opens · </span>{{ (stats.unique_ips_7d ?? 0).toLocaleString() }} unique
        </p>
      </div>
      <div v-tooltip.bottom="TIPS.window" class="cursor-help rounded-lg border border-gray-200 bg-white p-3">
        <p class="text-xs text-gray-500">Last 30 days</p>
        <p class="text-xl font-semibold tabular-nums">{{ stats.visits_30d.toLocaleString() }}</p>
        <p class="text-xs text-gray-400 tabular-nums">
          <span v-if="stats.opens_30d != null">{{ stats.opens_30d.toLocaleString() }} opens · </span>{{ (stats.unique_ips_30d ?? 0).toLocaleString() }} unique
        </p>
      </div>
      <div v-tooltip.bottom="TIPS.total" class="cursor-help rounded-lg border border-gray-200 bg-white p-3">
        <p class="text-xs text-gray-500">Total</p>
        <p class="text-xl font-semibold tabular-nums">{{ stats.visits_total.toLocaleString() }}</p>
        <p class="text-xs text-gray-400 tabular-nums">
          <span v-if="stats.opens_total != null">{{ stats.opens_total.toLocaleString() }} opens · </span>{{ (stats.unique_ips_total ?? stats.unique_ips).toLocaleString() }} unique
        </p>
      </div>
      <!-- The visitor's OWN address, not "any address this visit exposed" —
           every visit also carries our Cloudflare hop and the site's server,
           both hosting ranges, which is what made this read 95%. -->
      <div v-tooltip.bottom="TIPS.vpn" class="cursor-help rounded-lg border border-gray-200 bg-white p-3">
        <p class="text-xs text-gray-500">VPN suspected</p>
        <p class="text-xl font-semibold tabular-nums">
          {{ percent(stats.vpn_percent) }}%
          <span class="text-sm font-normal text-gray-500">({{ stats.vpn_suspected.toLocaleString() }})</span>
        </p>
      </div>
    </div>

    <!-- The other half of the funnel. Opens say a page was read; these say the
         Claim button was pressed. Clicks are SUMMED (one visit can press more
         than once); the rate is counted on VISITS, so a double tap cannot push
         it over 100%. -->
    <div v-if="stats" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <div v-tooltip.bottom="TIPS.clicksWindow" class="cursor-help rounded-lg border border-gray-200 bg-white p-3">
        <p class="text-xs text-gray-500">Claim clicks today</p>
        <p class="text-xl font-semibold tabular-nums">{{ (stats.claim_clicks_today ?? 0).toLocaleString() }}</p>
      </div>
      <div v-tooltip.bottom="TIPS.clicksWindow" class="cursor-help rounded-lg border border-gray-200 bg-white p-3">
        <p class="text-xs text-gray-500">Claim clicks · 7 days</p>
        <p class="text-xl font-semibold tabular-nums">{{ (stats.claim_clicks_7d ?? 0).toLocaleString() }}</p>
      </div>
      <div v-tooltip.bottom="TIPS.clicksWindow" class="cursor-help rounded-lg border border-gray-200 bg-white p-3">
        <p class="text-xs text-gray-500">Claim clicks · 30 days</p>
        <p class="text-xl font-semibold tabular-nums">{{ (stats.claim_clicks_30d ?? 0).toLocaleString() }}</p>
      </div>
      <div v-tooltip.bottom="TIPS.clicksWindow" class="cursor-help rounded-lg border border-gray-200 bg-white p-3">
        <p class="text-xs text-gray-500">Claim clicks · total</p>
        <p class="text-xl font-semibold tabular-nums">{{ (stats.claim_clicks_total ?? 0).toLocaleString() }}</p>
      </div>
      <div v-tooltip.bottom="TIPS.clickRate" class="cursor-help rounded-lg border border-gray-200 bg-white p-3">
        <p class="text-xs text-gray-500">Clicked / opened</p>
        <p class="text-xl font-semibold tabular-nums">
          {{ percent(stats.click_rate_percent ?? 0) }}%
          <span class="text-sm font-normal text-gray-500">({{ (stats.clicked_visits ?? 0).toLocaleString() }})</span>
        </p>
      </div>
    </div>

    <!-- WHAT THEY BROWSED ON.
         Four buckets that partition the set, so they add up to the visit
         total — `unknown` is a request that carried no user-agent and is
         reported rather than filed as a desktop. Each chip is a filter: it
         narrows the tiles, the countries and both tables at once. -->
    <div
      v-if="stats?.devices?.length"
      v-tooltip.bottom="TIPS.devices"
      class="flex cursor-help flex-wrap items-center gap-2 rounded-lg border border-gray-200 bg-white p-3"
    >
      <span class="text-xs font-medium text-gray-500">Devices:</span>
      <button
        v-for="d in stats.devices"
        :key="d.device_type"
        type="button"
        class="rounded-full border px-3 py-1 text-xs transition"
        :class="
          draft.device_type === d.device_type
            ? 'border-primary-500 bg-primary-50 text-primary-700'
            : 'border-gray-200 bg-gray-50 text-gray-700 hover:border-gray-300'
        "
        @click="filterByDevice(d.device_type)"
      >
        <span class="capitalize">{{ d.device_type }}</span>
        <b class="ml-1.5 tabular-nums">{{ d.visits.toLocaleString() }}</b>
        <span class="ml-1 text-gray-400 tabular-nums">· {{ d.visitors.toLocaleString() }} unique</span>
      </button>
    </div>

    <!-- WHO OPENED THESE PAGES, BY COUNTRY.
         One country per visit — the country of its own address (`primary_ip`),
         never every address the visit exposed. Counted the old way a single
         visit landed in each country its proxy chain touched, the columns
         summed to far more than the visit total, and the top entry was our own
         hosting rather than an audience.
         People is the figure that was asked for, so the table is ordered by it
         and it is the emphasised column. -->
    <div
      v-if="stats && (stats.top_countries.length || (stats.countries_unresolved?.visits ?? 0) > 0)"
      class="overflow-hidden rounded-lg border border-gray-200 bg-white"
    >
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-3 py-2">
        <p class="text-xs font-medium text-gray-700">
          Visitors by country
          <span class="font-normal text-gray-400">· where each visit's own address resolves</span>
        </p>
        <button
          v-if="hiddenCountryCount > 0 || showAllCountries"
          type="button"
          class="text-xs font-medium text-blue-600 hover:underline"
          @click="showAllCountries = !showAllCountries"
        >
          {{ showAllCountries ? 'Show top ' + COUNTRY_PREVIEW : 'Show all ' + stats.top_countries.length }}
        </button>
      </div>
      <table class="w-full text-sm">
        <thead class="bg-gray-50 text-xs text-gray-500">
          <tr>
            <th class="px-3 py-1.5 text-left font-medium">Country</th>
            <th class="px-3 py-1.5 text-right font-medium">People</th>
            <th class="px-3 py-1.5 text-right font-medium">Visits</th>
            <th class="px-3 py-1.5 text-right font-medium">Opens</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="c in visibleCountries" :key="c.country_code" class="border-t border-gray-100">
            <td class="px-3 py-1.5">
              {{ countryFlag(c.country_code) }} {{ countryName(c.country_code, c.country) }}
            </td>
            <td class="px-3 py-1.5 text-right font-semibold tabular-nums">
              {{ (c.visitors ?? 0).toLocaleString() }}
            </td>
            <td class="px-3 py-1.5 text-right tabular-nums text-gray-500">{{ c.visits.toLocaleString() }}</td>
            <td class="px-3 py-1.5 text-right tabular-nums text-gray-500">
              {{ (c.opens ?? c.visits).toLocaleString() }}
            </td>
          </tr>
          <!-- Shown rather than dropped, so the column can be reconciled
               against the visit total: geography is resolved by a queued job
               against a paid provider, and a visit recorded minutes ago or one
               that arrived while the quota was spent has no country yet. -->
          <tr v-if="(stats.countries_unresolved?.visits ?? 0) > 0" class="border-t border-gray-100 bg-gray-50">
            <td class="px-3 py-1.5 text-gray-500">No country resolved yet</td>
            <td class="px-3 py-1.5 text-right font-semibold tabular-nums text-gray-500">
              {{ (stats.countries_unresolved?.visitors ?? 0).toLocaleString() }}
            </td>
            <td class="px-3 py-1.5 text-right tabular-nums text-gray-500">
              {{ (stats.countries_unresolved?.visits ?? 0).toLocaleString() }}
            </td>
            <td class="px-3 py-1.5 text-right tabular-nums text-gray-500">
              {{ (stats.countries_unresolved?.opens ?? 0).toLocaleString() }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Filters -->
    <div class="grid gap-3 rounded-lg border border-gray-200 bg-white p-3 md:grid-cols-4">
      <div>
        <label class="mb-1 block text-xs font-medium text-gray-700">From</label>
        <DatePicker v-model="dateFrom" date-format="yy-mm-dd" show-icon fluid />
      </div>
      <div>
        <label class="mb-1 block text-xs font-medium text-gray-700">To</label>
        <DatePicker v-model="dateTo" date-format="yy-mm-dd" show-icon fluid />
      </div>
      <div>
        <label class="mb-1 block text-xs font-medium text-gray-700">Site</label>
        <Select
          v-model="draft.site_id"
          :options="siteOptions"
          option-label="label"
          option-value="value"
          placeholder="Any site"
          show-clear
          fluid
        />
      </div>
      <div>
        <label class="mb-1 block text-xs font-medium text-gray-700">Offer</label>
        <Select
          v-model="draft.special_offer_id"
          :options="offers"
          option-label="title"
          option-value="id"
          placeholder="Any offer"
          filter
          show-clear
          fluid
        />
      </div>
      <div>
        <label class="mb-1 block text-xs font-medium text-gray-700">Casino</label>
        <Select
          v-model="draft.casino_id"
          :options="casinos"
          option-label="name"
          option-value="id"
          placeholder="Any casino"
          filter
          show-clear
          fluid
        />
      </div>
      <div>
        <label class="mb-1 block text-xs font-medium text-gray-700">Country</label>
        <InputText v-model="draft.country_code" placeholder="GB" maxlength="2" fluid />
      </div>
      <div>
        <!-- Searches EVERY address of a visit, not just the primary one. -->
        <label class="mb-1 block text-xs font-medium text-gray-700">IP contains</label>
        <InputText v-model="draft.ip" placeholder="203.0.113" fluid />
      </div>
      <div>
        <label class="mb-1 block text-xs font-medium text-gray-700">Min opens</label>
        <InputNumber
          v-model="draft.min_opens"
          :min="2"
          :max="9999"
          placeholder="Any"
          show-buttons
          fluid
        />
      </div>
      <div>
        <!-- Written at record time from the user-agent. `Unknown` is the NULL
             bucket — a request that carried no user-agent at all — and is
             offered rather than hidden, so the four options partition the set. -->
        <label class="mb-1 block text-xs font-medium text-gray-700">Device</label>
        <Select
          v-model="draft.device_type"
          :options="DEVICE_OPTIONS"
          option-label="label"
          option-value="value"
          placeholder="Any device"
          show-clear
          fluid
        />
      </div>
      <div>
        <label class="mb-1 block text-xs font-medium text-gray-700">Seen as</label>
        <Select
          v-model="draft.ip_type as VisitIpType | undefined"
          :options="IP_TYPE_OPTIONS"
          option-label="label"
          option-value="value"
          placeholder="Any type"
          show-clear
          fluid
        />
      </div>

      <div class="flex items-center gap-2">
        <ToggleSwitch v-model="draft.mismatch_only as boolean" input-id="f-mismatch" />
        <label for="f-mismatch" class="text-sm text-gray-700">IP mismatch only</label>
      </div>
      <div class="flex items-center gap-2">
        <ToggleSwitch v-model="draft.vpn_only as boolean" input-id="f-vpn" />
        <label for="f-vpn" class="text-sm text-gray-700">VPN suspected only</label>
      </div>
      <div class="flex items-center gap-2">
        <ToggleSwitch v-model="draft.has_ipv6 as boolean" input-id="f-v6" />
        <label for="f-v6" class="text-sm text-gray-700">Has IPv6</label>
      </div>
      <!--
        Repeat visitors. Catches BOTH shapes a repeat takes: several opens
        folded into one record by the 30-minute window, and opens spread over
        several records. Filtering on the record count alone would hide the
        commonest repeat of all — someone who simply reloaded.
      -->
      <div class="flex items-center gap-2">
        <ToggleSwitch
          v-model="draft.repeat_only as boolean"
          input-id="f-repeat"
          :disabled="thresholdCoversRepeat"
        />
        <label
          for="f-repeat"
          class="text-sm"
          :class="thresholdCoversRepeat ? 'text-gray-400' : 'text-gray-700'"
          :title="thresholdCoversRepeat
            ? 'Already covered: Min opens is set to 2 or more'
            : 'Opened this offer more than once from the same address'"
        >
          Repeat opens only
        </label>
      </div>

      <div class="flex items-end gap-2">
        <Button label="Apply" icon="pi pi-filter" size="small" :disabled="!isDirty" :loading="loading" @click="applyFilters" />
        <Button label="Reset" icon="pi pi-times" size="small" outlined @click="resetFilters" />
      </div>
    </div>

    <!-- WHICH QUESTION THE TABLE ANSWERS.
         Visits is the audit record — one row per session. Unique clients
         folds those onto one row per address, which is what an operator means
         by "how many real people". Both read the SAME filters above, so the
         switch changes the grouping and never the set. -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <SelectButton
        v-model="view"
        :options="VIEW_OPTIONS"
        option-label="label"
        option-value="value"
        :allow-empty="false"
        size="small"
        @change="onViewChange"
      />
      <RecordCount
        v-if="view === 'visitors'"
        label="Unique clients"
        :total="visitorRecordTotal"
        :loading="loading"
      />
    </div>

    <DataTable
      v-if="view === 'visits'"
      v-model:selection="selected"
      :value="items"
      :loading="loading"
      striped-rows
      data-key="id"
      :pt="{ root: { class: 'text-sm' } }"
    >
      <template #empty>
        <div class="py-6 text-center text-gray-500">
          No visits recorded for these filters.
        </div>
      </template>

      <Column selection-mode="multiple" header-style="width:3rem" />

      <Column header="When">
        <template #body="{ data }">{{ formatDateTime(data.created_at) }}</template>
      </Column>

      <Column header="Offer">
        <template #body="{ data }">
          <RouterLink
            v-if="data.special_offer"
            :to="`/special-offers/${data.special_offer.id}/edit`"
            class="text-primary-600 hover:underline"
          >
            {{ data.special_offer.title }}
          </RouterLink>
          <span v-else class="text-gray-400">—</span>
        </template>
      </Column>

      <Column header="Casino">
        <template #body="{ data }">{{ data.special_offer?.casino?.name ?? '—' }}</template>
      </Column>

      <Column header="Site">
        <template #body="{ data }">{{ data.site?.name ?? '—' }}</template>
      </Column>

      <Column header="Primary IP">
        <template #body="{ data }">
          <button
            type="button"
            class="font-mono hover:underline"
            title="Copy"
            @click="copyIp(data.primary_ip)"
          >
            {{ data.primary_ip ?? '—' }}
          </button>
        </template>
      </Column>

      <!--
        OPENS and CLICKS sit HERE, directly after the address, and not at the
        far right where they began. Both figures are about THAT address — "how
        many times did this IP open this offer, and did it ever press Claim" —
        and at the end of the row they were past a horizontal scroll, so the
        answer to the question the screen exists to answer was the one thing
        not on screen. They stay a PAIR: the two halves of one funnel, read
        together or not at all.

        OPENS — the number the dedup window used to hide.

        The big figure is every open of THIS offer from THIS address, repeats
        inside the 30-minute window included, so opening the same link five
        times on one device reads as 5 even though it is still one row. The
        small line separates those opens into sessions, because "5 opens in 1
        record" (a reload) and "5 opens in 5 records" (five returns) are
        different visitors and must not look the same.
      -->
      <Column header="Opens">
        <template #body="{ data }">
          <span
            class="tabular-nums font-medium"
            :title="`${data.ip_offer_opens} open(s) of this offer from ${data.primary_ip ?? 'this record'}`"
          >{{ data.ip_offer_opens }}</span>
          <div v-if="data.ip_offer_visits > 1" class="text-xs text-gray-500">
            in {{ data.ip_offer_visits }} records
          </div>
          <div v-else-if="data.open_count > 1" class="text-xs text-gray-500">
            this record
          </div>
        </template>
      </Column>

      <!--
        CLICKS — the other half of the funnel, read exactly like Opens above.

        The big figure is every press of Claim on THIS offer from THIS
        address, so it answers "did this visitor actually go to the operator,
        and how often" rather than "did this one page view". Zero is a real
        answer and is shown as one: a visitor who read the terms and left is
        the single most common outcome on these pages, and a dash would make
        it look like missing data instead of the finding it is.

        The sub-line separates the address's total from THIS record's own
        count, for the same reason Opens separates records: "3 clicks from
        this address, 1 of them here" and "3 clicks all in this record" are
        different visitors.

        `?? 0` throughout, so a panel built after this still renders against
        an API deployed before it, or before the migration has run.
      -->
      <Column header="Clicks">
        <template #body="{ data }">
          <span
            v-if="(data.ip_offer_clicks ?? 0) > 0"
            class="tabular-nums font-semibold text-emerald-600"
            :title="`${data.ip_offer_clicks} Claim press(es) on this offer from ${data.primary_ip ?? 'this record'}`"
          >{{ data.ip_offer_clicks }}</span>
          <span v-else class="text-gray-500" title="This address never pressed Claim on this offer">
            not clicked
          </span>
          <div
            v-if="(data.ip_offer_clicks ?? 0) > 0 && (data.ip_offer_clicks ?? 0) !== (data.claim_clicks ?? 0)"
            class="text-xs text-gray-500"
          >
            {{ data.claim_clicks ?? 0 }} in this record
          </div>
        </template>
      </Column>

      <Column header="Location">
        <template #body="{ data }">
          <span v-if="data.country_code">
            {{ countryFlag(data.country_code) }} {{ countryName(data.country_code, data.country) }}
          </span>
          <span v-else class="text-gray-400">—</span>
          <div v-if="data.city" class="text-xs text-gray-500">{{ data.city }}</div>
        </template>
      </Column>

      <!-- Next to Location, as on the Newsletter and Users screens and for
           the same reason: the country says WHERE somebody opened the offer,
           this says WHAT on. A datacentre address and a real phone read alike
           until the two sit side by side. -->
      <Column header="Device" :style="{ width: '210px' }">
        <template #body="{ data }">
          <DeviceCell :device="data.device ?? null" :summary="data.device_summary ?? ''" />
        </template>
      </Column>

      <Column header="ISP">
        <template #body="{ data }">
          <span class="text-xs">{{ data.isp ?? '—' }}</span>
        </template>
      </Column>

      <Column header="IPv4 / IPv6">
        <template #body="{ data }">
          <div class="font-mono text-xs">{{ data.client_ipv4 ?? '—' }}</div>
          <div class="font-mono text-xs text-gray-500">{{ data.client_ipv6 ?? '—' }}</div>
        </template>
      </Column>

      <Column header="IPs">
        <template #body="{ data }">
          <span class="tabular-nums">{{ data.unique_ip_count }}</span>
        </template>
      </Column>

      <Column header="Flags">
        <template #body="{ data }">
          <div class="flex flex-wrap gap-1">
            <Tag v-if="data.ip_mismatch" value="IP mismatch" severity="danger" />
            <Tag v-if="data.vpn_suspected" value="VPN suspected" severity="warn" />
            <Tag v-if="data.is_proxy" value="Proxy" severity="danger" />
            <Tag v-if="data.is_hosting" value="Hosting" severity="info" />
            <span
              v-if="!data.ip_mismatch && !data.vpn_suspected && !data.is_proxy && !data.is_hosting"
              class="text-gray-400"
            >—</span>
          </div>
        </template>
      </Column>

      <Column header-style="width:5rem">
        <template #body="{ data }">
          <Button icon="pi pi-eye" text size="small" title="Detail" @click="openDetail(data)" />
        </template>
      </Column>
    </DataTable>

    <!-- ── MY REAL UNIQUE CLIENTS ─────────────────────────────────────────
         One row per ADDRESS, with everything that address ever did folded
         onto it. The identity is `primary_ip` — what the site's own server
         reported about the browser — which is the same identity the unique
         tiles count and the dedup window keys on, so this list and those
         tiles agree by construction.

         It is NOT a person, and the empty state says so: a household behind
         one NAT is one row, and a phone moving between wifi and mobile data
         is two. That is the best an address can support, and it is stated
         rather than implied. -->
    <DataTable
      v-else
      :value="visitors"
      :loading="loading"
      striped-rows
      data-key="ip"
      :pt="{ root: { class: 'text-sm' } }"
    >
      <template #empty>
        <div class="py-6 text-center text-gray-500">
          No clients recorded for these filters.
        </div>
      </template>

      <Column header="Client">
        <template #body="{ data }">
          <button
            type="button"
            class="font-mono hover:underline"
            title="Copy"
            @click="copyIp(data.ip)"
          >
            {{ data.ip }}
          </button>
          <div v-if="data.vpn_suspected" class="mt-0.5">
            <Tag value="VPN suspected" severity="warn" />
          </div>
        </template>
      </Column>

      <Column header="Country">
        <template #body="{ data }">
          <span v-if="data.country_code">
            {{ countryFlag(data.country_code) }} {{ countryName(data.country_code, data.country) }}
          </span>
          <span v-else class="text-gray-400">Not resolved yet</span>
        </template>
      </Column>

      <Column header="Device">
        <template #body="{ data }">
          <span class="capitalize">{{ data.device_type ?? 'unknown' }}</span>
        </template>
      </Column>

      <!-- The three figures that describe this client, in the same order and
           with the same meanings as everywhere else on the screen: sessions,
           page opens, Claim presses. -->
      <Column header="Visits">
        <template #body="{ data }"><span class="tabular-nums">{{ data.visits.toLocaleString() }}</span></template>
      </Column>

      <Column header="Opens">
        <template #body="{ data }">
          <span class="font-semibold tabular-nums">{{ data.opens.toLocaleString() }}</span>
        </template>
      </Column>

      <Column header="Claim clicks">
        <template #body="{ data }">
          <span class="font-semibold tabular-nums" :class="data.claim_clicks > 0 ? 'text-green-700' : 'text-gray-400'">
            {{ data.claim_clicks.toLocaleString() }}
          </span>
        </template>
      </Column>

      <Column header="Offers">
        <template #body="{ data }">
          <span class="tabular-nums">{{ data.offers.toLocaleString() }}</span>
          <span v-if="data.sites > 1" class="ml-1 text-xs text-gray-400">on {{ data.sites }} sites</span>
        </template>
      </Column>

      <Column header="First seen">
        <template #body="{ data }">{{ formatDateTime(data.first_seen_at) }}</template>
      </Column>

      <Column header="Last seen">
        <template #body="{ data }">{{ formatDateTime(data.last_seen_at) }}</template>
      </Column>
    </DataTable>


    <Paginator
      v-if="(view === 'visitors' ? visitorTotal : total) > perPage"
      :first="view === 'visitors' ? visitorFirst : first"
      :rows="perPage"
      :total-records="view === 'visitors' ? visitorTotal : total"
      @page="onPage"
    />

    <VisitDetailDialog v-model:visible="detailVisible" :visit="detailVisit" />
  </div>
</template>
