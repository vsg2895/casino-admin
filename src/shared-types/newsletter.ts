import type { Site } from './site'
import type { DeviceProfile } from './deviceProfile'
import type { SignupIpSource } from './signupOrigin'

// Fields match NewsletterResource.php — a newsletter subscriber for a site.
export interface Newsletter {
  id: number
  site_id: number
  site?: Site
  email: string
  full_name: string | null
  verified: boolean
  // When the subscriber clicked the verify link; null if they never did
  // (or the row predates the column). Drives the post-verification
  // promotion delay.
  verified_at: string | null
  /**
   * The address this signup came from, or null.
   *
   * Null on every row written before the column existed, and on an imported
   * one — a spreadsheet of addresses has no visitor behind it.
   */
  ip_address: string | null
  /** Which claim `ip_address` came from. See {@link SignupIpSource}. */
  ip_source: SignupIpSource | null
  /** ISO-3166 alpha-2. Often present before the rest: Cloudflare states it for free. */
  country_code: string | null
  /** The country's NAME, which only the paid lookup supplies. */
  country: string | null
  /**
   * The country the SUBSCRIBER CHOSE on the signup form, as ISO 3166-1
   * alpha-2 — a CLAIM, where the two fields above are an OBSERVATION.
   *
   * Null on most rows and that is normal: the field is optional, so a visitor
   * who ignores it still subscribes. Null also on every row written before the
   * form had it. Never confuse it with `country_code`: the interesting case is
   * when the two DISAGREE, which is a traveller or a VPN.
   */
  declared_country_code: string | null
  /** That code's English name, derived on the server so a rename reaches every row at once. */
  declared_country: string | null
  /**
   * WHERE ON THE SITE they subscribed, and what that page promised.
   *
   * `source_path` is whatever page the form was on, on every row the client
   * told us about. The other three are a SNAPSHOT of the special offer that
   * page was for, taken at signup and never refreshed — editing the offer
   * afterwards does not change them, because what somebody was offered when
   * they handed over their address is a historical fact.
   *
   * `special_offer_id` can be null while the snapshot survives: the foreign key
   * is nullOnDelete, so a deleted offer loses its reference and keeps its
   * promise. The TITLE is present only on the admin listing, which eager-loads
   * it.
   *
   * `signup_free_spins_type_id` is what the whole targeting chain compares — a
   * promotion template aimed at that type is the one this subscriber receives.
   * It is non-null only while `signup_is_free_spin_offer` is true; the API
   * writes both halves together or neither.
   *
   * All null / false is the ordinary case: an old cached page, a client with
   * JavaScript off, or a subscription from any page that was not an offer's.
   */
  source_path: string | null
  special_offer_id: number | null
  special_offer_title?: string | null
  signup_is_free_spin_offer: boolean
  signup_free_spins_type_id: number | null
  signup_free_spins_type?: string | null
  region: string | null
  city: string | null
  /**
   * WHAT they signed up from, beside where.
   *
   * Null on a row written before the column, and on any signup whose client
   * sent nothing — JavaScript off, a cached page, a direct API call. Null is
   * "nothing was recorded", which is not the same as an empty object.
   */
  device: DeviceProfile | null
  /**
   * The same profile as one line — "Mobile · iOS 17.4 · Safari 17".
   *
   * Built on the SERVER by the class that wrote the profile, so the list cell,
   * a detail panel and the CSV export cannot word it three different ways.
   * Empty string when there is nothing nameable; the screen renders a dash.
   */
  device_summary: string
  created_at: string
  deleted_at?: string | null
}

/**
 * The four buckets the subscriber list's Device filter offers.
 *
 * Read from `signup_device.type`, which App\Support\DeviceProfile normalises
 * to exactly three words. `unknown` is BOTH shapes of "we do not know" — no
 * device block at all (a subscriber from before this was collected, or one
 * with JavaScript off) and a block whose type the browser never stated.
 */
export type NewsletterDeviceFilter = 'mobile' | 'desktop' | 'tablet' | 'unknown'
