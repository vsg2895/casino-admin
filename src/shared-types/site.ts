export type LegalIdentityField =
  | 'legal_entity_name'
  | 'registered_address'
  | 'company_number'
  | 'governing_law'
  | 'contact_email'
  | 'support_email'
  | 'privacy_email'

// Fields match SiteResource.php exactly. api_key is never present.
export interface Site {
  id: number
  name: string
  slug: string
  domain: string
  // One short sentence saying what makes this brand different. It is appended to
  // every generated legal page's meta description, so the eleven standard pages
  // stop reading identically across the sibling domains. Null = the previous
  // generic wording.
  positioning: string | null
  revalidation_url: string | null
  settings: Record<string, unknown> | null
  active: boolean
  /**
   * Whether this site mails the people who subscribe to it.
   *
   * Off, the signup form still works and the subscriber is still recorded —
   * only the outbound mail stops, and those subscribers stay unverified because
   * they were never sent a link to click.
   */
  newsletter_emails_enabled: boolean
  /**
   * Does this site's email carry the "{site} is operated by {operator}." line?
   *
   * THREE states, not a boolean. 'inherit' is the default and follows the
   * network-wide switch on OperatorSetting, so the line can be turned on or off
   * everywhere in one edit; 'on' and 'off' pin this one site either way.
   */
  operator_line_mode: 'inherit' | 'on' | 'off'
  /**
   * Does this site publish the countries filter? Opt-in per site, off by
   * default. The public /countries endpoints 404 when it is false, so this is
   * what the front end reads to decide whether to render the nav link at all.
   */
  countries_enabled: boolean
  /** Countries whose page this site keeps out of search engines. Admin responses only. */
  noindex_country_ids?: number[]
  /**
   * Does this site display AND accept visitor reviews? Opt-in per site, off by
   * default. Gates both directions — the public read and write endpoints 404
   * when it is false.
   */
  reviews_enabled: boolean
  review_auto_publish: boolean
  /** Whether this site renders the casino's factual operator profile. */
  operator_profile_enabled: boolean
  /** Whether reviews carry a named reviewer. Requires author_name to be set. */
  byline_enabled: boolean
  /** Whether this site publishes editorial guides. */
  guides_enabled: boolean
  /** Publish a /news section on this site. Off by default, like every flag. */
  news_enabled: boolean
  /** Publish the Bonus area (menu + home-page sections) on this site. */
  bonus_enabled: boolean
  /** Noindex (and leave out of the sitemap) casino/offer pages without this site's own description. */
  noindex_without_override: boolean
  /** The site whose casino/offer text is the shared default (never has overrides). */
  is_default_content_site: boolean
  /**
   * Open the discussion board at /forum.
   *
   * Distinct from `reviews_enabled`, which is the /reviews feed that used to
   * live at that path. Switching this on also deactivates the site's
   * /forum -> /reviews redirect, which would otherwise shadow the board.
   */
  forum_enabled: boolean
  /**
   * Allow visitors to register and sign in — /login, /register and the
   * header's account control.
   *
   * Separate from the board so a site can collect members before it opens
   * discussions. The board implies accounts, so an open board with this off
   * still permits sign-in.
   */
  accounts_enabled: boolean
  /**
   * Cache health, denormalised so the sites list needs no aggregate.
   *
   * Null until the first attempt. A `failed` status with an error is the state
   * that matters: it means an editor's save did not reach the public site.
   */
  last_revalidated_at: string | null
  last_revalidation_status: 'success' | 'failed' | null
  last_revalidation_error: string | null
  author_name: string | null
  author_role: string | null
  author_bio: string | null
  author_avatar_path: string | null
  /** Slug of the CMS page describing how reviews are done. */
  methodology_page_slug: string | null
  /**
   * Legal identity — rendered into legal pages, the footer and the
   * Organization JSON-LD. An empty value hides its line publicly.
   */
  legal_entity_name: string | null
  registered_address: string | null
  company_number: string | null
  governing_law: string | null
  contact_email: string | null
  support_email: string | null
  privacy_email: string | null
  /** Analytics service the site runs, by name; null = none. Named in the Privacy and Cookie policies. */
  analytics_provider: string | null
  /** Required identity fields still empty — shown as an admin warning. */
  legal_identity_missing: LegalIdentityField[]
  created_at: string
  updated_at: string
}

/**
 * Returned only by POST /admin/sites and POST /admin/sites/{id}/rotate-key.
 * The api_key is the plain text value shown exactly once.
 *
 * IT IS NOT A `Site`, and this used to say `extends Site`, which was a lie the
 * compiler could not catch: `SiteRegistrationResource` on the backend emits
 * TEN fields, while `SiteResource` — what the listing returns — emits around
 * fifty. Typed as a full Site, the rotate response could be written straight
 * into the sites list, and every field the resource does not send arrived as
 * `undefined`: the row then showed Countries "Off", Reviews "Off" and Cache
 * "Unknown" for a site that had all three on, until the page was reloaded.
 *
 * Built with `Pick` from Site rather than restated, so a renamed field on Site
 * is a compile error here instead of silent drift. KEEP THIS LIST IN STEP WITH
 * App\Http\Resources\SiteRegistrationResource.
 */
export type SiteRegistrationResponse = Pick<
  Site,
  'id' | 'name' | 'slug' | 'domain' | 'revalidation_url' | 'settings' | 'active' | 'created_at' | 'updated_at'
> & {
  api_key: string
  this_key_will_not_be_shown_again: true
}
