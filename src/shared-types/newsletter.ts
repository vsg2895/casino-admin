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
