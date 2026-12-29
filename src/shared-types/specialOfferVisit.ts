/**
 * Special Offers visitor IP records.
 *
 * Mirrors App\Http\Resources\SpecialOfferVisitResource and
 * SpecialOfferVisitIpResource. snake_case, because that is what the API sends
 * — the admin converts at the boundary, it does not reshape the API.
 */
import type { DeviceProfile } from './deviceProfile'

import type { SignupIpSource } from './signupOrigin'

/**
 * Where a value came from. Mirrors the `type` enum on special_offer_visit_ips.
 *
 * The server-side names are NOT restated here — they are
 * {@link SignupIpSource}, which is also what the signup tables store, so the
 * two cannot drift. This adds only the two CLIENT probes, which exist nowhere
 * else: they come from the page's own JavaScript reporting its connection, are
 * spoofable by anyone who can POST, and have no counterpart on a signup row
 * because the subscribe form runs no such probe.
 */
export type VisitIpType = SignupIpSource | 'client_ipv4' | 'client_ipv6'

/**
 * WHO said it.
 *
 * `client_reported` is spoofable — anyone can POST any address — and the admin
 * is required to badge it as such rather than showing it beside a
 * `server_seen` value as if the two carried equal weight.
 */
export type VisitIpSource = 'server_seen' | 'client_reported'

export interface SpecialOfferVisitIp {
  id: number
  ip: string
  /** null for an mDNS hostname, which is not an address at all. */
  ip_version: 4 | 6 | null
  is_private: boolean
  is_mdns: boolean
  type: VisitIpType
  source: VisitIpSource

  country_code: string | null
  country: string | null
  region: string | null
  city: string | null
  latitude: number | null
  longitude: number | null
  timezone: string | null
  isp: string | null
  org: string | null
  asn: string | null
  is_proxy: boolean
  is_vpn: boolean
  is_hosting: boolean
  /** Set once a lookup has been ATTEMPTED — success or failure. */
  geo_resolved_at: string | null
  /** Detail view only. The provider's whole payload. */
  geo_raw?: Record<string, unknown> | null
}

export interface SpecialOfferVisit {
  id: number
  visit_uuid: string
  created_at: string | null

  special_offer_id: number
  special_offer?: {
    id: number
    title: string
    slug: string
    casino: { id: number; name: string } | null
  }
  site?: { id: number; name: string; slug: string }

  primary_ip: string | null

  /** Flattened from the primary address, so the list needs no per-row walk. */
  country_code: string | null
  country: string | null
  city: string | null
  isp: string | null

  ip_mismatch: boolean
  vpn_suspected: boolean
  is_proxy: boolean
  is_hosting: boolean
  unique_ip_count: number

  /**
   * HOW OFTEN THE LINK WAS OPENED.
   *
   * `open_count` is this record's own — the first open plus every repeat the
   * 30-minute dedup window folded into it, which is why a reload adds no row
   * but is not lost either. `ip_offer_opens` is the same address against the
   * same offer across ALL records, and is what the Opens column shows.
   * `ip_offer_visits` is how many records those opens are spread over: four
   * opens in one record is someone reloading, four in four is someone coming
   * back on four days.
   *
   * A record with no primary_ip reports its own count for all three rather
   * than 0 — an unknown address is not an identity and is never grouped with
   * other unknowns.
   */
  open_count: number
  /**
   * How many times this visit pressed Claim, and when it last did.
   *
   * 0 is a real answer, not a gap: the page was opened and the button was not
   * pressed. Together with `open_count` these two are the funnel — opens on
   * one side, intent on the other.
   */
  claim_clicks: number
  last_claim_click_at: string | null
  ip_offer_opens: number
  ip_offer_visits: number
  /**
   * Clicks by THIS address on THIS offer, across every visit it made — the
   * click counterpart of `ip_offer_opens`. Falls back to the row's own
   * `claim_clicks` when the address could not be resolved, because an unknown
   * address is not an identity and is never summed with other unknown ones.
   */
  ip_offer_clicks: number

  /** The LAST open. `created_at` is the first. */
  last_opened_at: string | null

  client_ipv4: string | null
  client_ipv6: string | null

  device_type: string | null
  browser: string | null
  os: string | null

  /**
   * The browser's OWN report, as the newsletter and the forum already record
   * it. The three fields above are parsed from the User-Agent, which browsers
   * freeze and clients may lie in; this is what the page actually asked the
   * browser and got back.
   *
   * `null` for a visit recorded before the column existed, one from a client
   * with JavaScript off, or a direct API call — rendered as a dash, because
   * "never asked" and "asked and learned nothing" are different facts.
   */
  device: DeviceProfile | null
  /** Server-built one-liner ("Mobile · iOS 17.4 · Safari 17"); '' when empty. */
  device_summary: string
  /** What the visitor answered in the cookie banner when this was recorded. */
  consent: 'all' | 'necessary' | null

  /**
   * TRUE / FALSE / null, and null is NOT "they agree": it means one of the two
   * zones is unknown. Render the three states distinctly.
   */
  timezone_mismatch: boolean | null

  // Detail view only.
  page_url?: string | null
  referer?: string | null
  user_agent?: string | null
  accept_language?: string | null
  browser_timezone?: string | null
  screen_size?: string | null
  platform?: string | null
  headers_raw?: Record<string, string | null> | null

  ips?: SpecialOfferVisitIp[]
}

export interface SpecialOfferVisitStats {
  visits_today: number
  visits_7d: number
  visits_30d: number
  visits_total: number
  /**
   * PAGE OPENS, which is not the visit count above it.
   *
   * A second hit on the same offer from the same address within thirty minutes
   * reuses the existing row and increments `open_count`, so a visit row is a
   * SESSION and every reload, back-button return and second look inside that
   * window was invisible on this screen. `opens_*` is `SUM(open_count)` and is
   * always >= the matching `visits_*`.
   *
   * Optional, because a build of this SPA may be newer than the API it talks
   * to during a deploy.
   */
  opens_today?: number
  opens_7d?: number
  opens_30d?: number
  opens_total?: number
  /** All-time distinct PRIMARY addresses. Kept for builds older than the per-window tiles. */
  unique_ips: number
  /**
   * Distinct visitors per window — one address per visit, the PRIMARY one.
   *
   * NOT every address a visit exposed. A single visit records the transport
   * peer, whatever the proxy headers claimed and both browser probes, so
   * counting all of them made one person look like three or four and let this
   * number EXCEED the visit count beside it. It is `primary_ip` — the address
   * the resolver settled on, the one the Opens and Clicks columns group by and
   * the one the dedup window keys on — so a reload or a return from the same
   * address counts once, and the figure can never exceed the visits.
   *
   * Visits whose address could not be resolved are not counted: an unknown
   * address is not an identity, and folding the unknown ones together would
   * invent a visitor.
   *
   * These do NOT sum to the total: an address seen 40 days ago and again today
   * is counted in both `unique_ips_30d` and `unique_ips_today`, which is what
   * makes each one answer "how many different people in this window".
   */
  unique_ips_today: number
  unique_ips_7d: number
  unique_ips_30d: number
  unique_ips_total: number
  /** Claim presses, SUMMED — one visit can hold several. */
  claim_clicks_today: number
  claim_clicks_7d: number
  claim_clicks_30d: number
  claim_clicks_total: number
  /** Visits with at least one press. The numerator of the conversion rate. */
  clicked_visits: number
  /**
   * `clicked_visits` over `visits_total`, to ONE DECIMAL.
   *
   * A real conversion here is a fraction of a percent, and an integer percent
   * printed every one of them as a flat `0` beside a non-zero count — which
   * reads as a broken tile rather than as a small number.
   */
  click_rate_percent: number
  vpn_suspected: number
  /**
   * Percent of the FILTERED set, not of all time, to one decimal.
   *
   * It counts visits whose OWN address — `primary_ip`, the one the site's
   * server states about the browser — is flagged by the IP intelligence
   * provider. It used to count a visit if ANY address on it was flagged, and
   * every visit carries our own infrastructure's addresses (the transport peer
   * is Cloudflare or the load balancer), so the figure described our servers
   * and sat at 95%.
   */
  vpn_percent: number
  /**
   * HOW MANY PEOPLE PER COUNTRY, ordered by people.
   *
   * One country per visit — the country of its `primary_ip`. It used to be
   * built from every address a visit exposed, so a single visit was counted
   * once in each country its proxy chain touched and the breakdown summed to
   * far more than the visit total, with the hosting country at the top.
   *
   *   visitors  distinct addresses — the people figure;
   *   visits    sessions;
   *   opens     page opens, always the largest of the three.
   */
  top_countries: Array<{
    country_code: string
    country?: string | null
    visitors?: number
    visits: number
    opens?: number
  }>
  /**
   * Visits whose country could not be established — no geo lookup yet, an
   * exhausted provider quota, or no address at all.
   *
   * Published so the country figures can be reconciled against the total
   * instead of silently falling short of it.
   */
  countries_unresolved?: { visitors: number; visits: number; opens: number }
  /**
   * WHAT THEY BROWSED ON, over the same filtered set.
   *
   * `device_type` is written at record time from the user-agent and is one of
   * `desktop` / `mobile` / `tablet`, or `unknown` for a request that carried no
   * user-agent at all. The unknown bucket is REPORTED rather than folded into
   * desktop, so the four rows partition the set and sum to `visits_total`.
   *
   * Optional, because a build of this SPA may be newer than the API it is
   * talking to during a deploy.
   */
  devices?: Array<{
    device_type: SpecialOfferVisitDeviceType
    visits: number
    opens: number
    visitors: number
  }>
}

/** The four buckets the device filter and the device breakdown both use. */
export type SpecialOfferVisitDeviceType = 'desktop' | 'mobile' | 'tablet' | 'unknown'

/**
 * ONE ROW PER REAL VISITOR, folded from every visit that address ever made.
 *
 * ── WHAT A VISITOR IS HERE ──────────────────────────────────────────────────
 *
 * It is `primary_ip` — the address the site's own server reported about the
 * browser (`X-Visitor-IP`) — which is the identity the whole screen already
 * uses: the 30-minute dedup window keys on it, the unique tiles count it and
 * the country breakdown resolves it. So this list and those tiles agree by
 * construction.
 *
 * It is NOT a person, and the screen says so rather than pretending:
 * a household or office behind one NAT is ONE row, a phone moving between
 * wifi and mobile data is TWO, and a visit whose address could not be
 * resolved has no identity and is excluded entirely.
 */
export interface SpecialOfferVisitor {
  ip: string
  country_code: string | null
  country: string | null
  /** `MIN()` over the visits — a deterministic pick, not a majority. */
  device_type: string | null
  /** Sessions. A reload inside the dedup window is not a new one. */
  visits: number
  /** `SUM(open_count)` — how many times they opened a page. */
  opens: number
  /** `SUM(claim_clicks)` — how many times they pressed Claim. */
  claim_clicks: number
  /** How many DIFFERENT offers they looked at. */
  offers: number
  /** How many different sites of the network they were seen on. */
  sites: number
  /** True if any of their visits was flagged by the IP intelligence provider. */
  vpn_suspected: boolean
  first_seen_at: string | null
  last_seen_at: string | null
}

/** The hand-built visitors endpoint: no total, only "is there another page". */
export interface SpecialOfferVisitorsResponse {
  data: SpecialOfferVisitor[]
  meta: { has_more: boolean; per_page: number; current_page: number }
}

export interface SpecialOfferVisitFilters {
  /** `desktop` | `mobile` | `tablet` | `unknown`; anything else is ignored. */
  device_type?: SpecialOfferVisitDeviceType
  date_from?: string
  date_to?: string
  special_offer_id?: number
  casino_id?: number
  site_id?: number
  country_code?: string
  /** Searches across EVERY address of a visit, not just the primary one. */
  ip?: string
  ip_type?: VisitIpType
  mismatch_only?: boolean
  /**
   * Only addresses that opened the offer MORE THAN ONCE — counting both the
   * repeats folded into a single record by the 30-minute window and the ones
   * spread over several records.
   */
  repeat_only?: boolean
  /**
   * The same filter with a number instead of a checkbox: keep only addresses
   * with at least this many opens of the offer. `repeat_only` is exactly
   * `min_opens: 2`, and when both are sent the larger threshold wins.
   * Anything below 2 is ignored — every record has at least one open.
   */
  min_opens?: number
  vpn_only?: boolean
  has_ipv6?: boolean
  page?: number
  per_page?: number
}
