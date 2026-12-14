import type { Site } from './site'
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
  created_at: string
  deleted_at?: string | null
}
