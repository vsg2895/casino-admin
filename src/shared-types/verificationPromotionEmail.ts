import type { PromotionTargeting } from './promotionTargeting'

// Fields match VerificationPromotionEmailResource.php exactly.
//
// This is the ONE global post-verification promotion — there is deliberately no
// `site_id`. Subscribers from every registered site receive this same template,
// so only placeholders available on every site may be used:
// {{site_name}}, {{site_url}}, {{email}}, {{year}}, {{unsubscribe_url}}.
// Body fields (intro/secondary/disclaimer/notice/tagline/disclosure) support **bold**.

// One footer navigation link — label + destination URL (both accept placeholders).
export interface FooterLink {
  label: string
  url: string
}

// One offer "ticket" term — a column label + its value (e.g. Wagering / 40x).
export interface OfferTerm {
  label: string
  value: string
}

/**
 * ONE post-verification campaign.
 *
 * This section held exactly ONE template until 2026-12-28 and was addressed
 * with no id. It is a LIST now, so a campaign can be written per country and
 * per free-spin type — the same arrangement bonus templates already had.
 *
 * The singleton endpoints still answer and return the DEFAULT campaign (the
 * oldest). Roughly twenty callers want "a template" rather than "the right
 * template for this person": the preview, the test sender, the per-site
 * override screens and the branding defaults. WHO GETS WHICH is the selector's
 * question, never this one's.
 */
export interface VerificationPromotionEmail extends PromotionTargeting {
  /** The operator's label. 'Default' on the row the migration renamed. */
  name: string
  /**
   * Whether people already past the delay when this was switched on are
   * eligible.
   *
   * FALSE on anything new, so activating a campaign cannot mail the historical
   * list. TRUE on the campaign that was already running when the list arrived —
   * it never had a backfill line and must not acquire one.
   */
  include_existing: boolean
  /**
   * When it was last switched on, and — with `include_existing` off — the
   * backfill line itself. Read-only: only the activate endpoint writes it.
   */
  activated_at: string | null
  id: number
  from_name: string
  from_email: string
  subject: string
  // Removable content blocks — null means the email omits that block entirely.
  preheader: string | null
  hero_image_url: string | null
  hero_url: string | null
  top_button_text: string | null
  // Where the TOP button points. Empty falls back to `hero_url`, then the site.
  top_button_url: string | null
  heading: string | null
  intro_text: string | null
  // Intro paragraph styling. Null means "as before": the layout's own 16px, and
  // no panel. A background colour turns the paragraph into a padded panel like
  // the responsible-gambling notice.
  intro_text_font_size: number | null
  intro_text_background_color: string | null
  secondary_text: string | null
  cta_button_text: string | null
  // Where the CTA points. Empty falls back to `hero_url`, then the site URL — so
  // leaving it blank keeps the button's existing destination.
  cta_button_url: string | null
  // Label size for BOTH buttons, in px. One value on purpose: the two buttons
  // share a fixed width so they read as one repeated call to action, and
  // different label sizes would undo that. Null = the layout's own 16px.
  button_text_font_size: number | null
  disclaimer_text: string | null
  // Structural — the opt-out link is legally required and cannot be removed.
  unsubscribe_label: string
  // Blocks the admin has switched OFF. Every one of them still has its text
  // stored in its own field, so restoring a block means dropping its key from
  // here — nothing is ever retyped. Keys come from `optional_blocks`.
  hidden_blocks: string[]
  // Read-only catalogue of everything that can be hidden, served by the API so
  // the editor never duplicates the list.
  optional_blocks: string[]
  // Read-only: the brand site's active Social Links, in admin order, that the
  // footer's Follow row shows (hidden with the `social_links` block). Managed on
  // the Social Links page; the editor never sends it back.
  social_links: VerificationPromotionSocialLink[]
  // Read-only: the public origin this email is SENT AS — the fixed brand's, not
  // the subscriber's site, the same value {{site_url}} resolves to. The editor
  // writes an uploaded hero image under it (`<brand_site_url>/media/<path>`) so
  // the artwork comes from the sending domain, not the shared API host.
  brand_site_url: string
  // Read-only sizing bounds, so the admin input never hard-codes them.
  intro_text_min_size: number
  intro_text_max_size: number
  intro_text_default_size: number
  button_text_min_size: number
  button_text_max_size: number
  button_text_default_size: number
  // Which site the PREVIEW and test render {{site_name}} / {{site_url}} against.
  // Persisted so reopening the editor keeps the admin's choice. NOT ownership —
  // this template is global, and the automatic send resolves the site from each
  // subscriber's own newsletters.site_id.

  // ── New design components (removable — null omits the block) ─────────────────
  header_brand_text: string | null
  // Thin green strip at the top: the one-line email-confirmed fact.
  confirmation_text: string | null
  eyebrow_text: string | null
  // Bonus-amount headline of the offer "ticket".
  highlight_text: string | null
  // Ordered list of the ticket's term columns. Always an array (may be empty).
  offer_terms: OfferTerm[]
  responsible_notice_text: string | null
  footer_tagline: string | null
  // Ordered list of footer nav links. Always an array (may be empty).
  footer_links: FooterLink[]
  affiliate_disclosure_text: string | null
  // Footer legal / contact lines
  reason_text: string | null
  age_disclaimer_text: string | null
  postal_address: string | null
  contact_email: string | null
  email_preferences_label: string | null
  email_preferences_url: string | null
  copyright_text: string | null

  // Palette (hex). Never null; the API fills in the design default.
  button_color: string
  accent_color: string
  background_color: string
  body_background_color: string
  header_color: string
  heading_color: string
  text_color: string
  secondary_text_color: string
  muted_text_color: string
  footer_background_color: string
  footer_link_color: string
  footer_text_color: string

  // ── Settings ───────────────────────────────────────────────────────────────
  // Master switch for the whole feature. False = nothing is ever sent.
  active: boolean
  // Minutes after `newsletters.verified_at` (the moment the subscriber clicked
  // the verify link) at which the promotion becomes eligible — not measured
  // from when they subscribed.
  delay_minutes: number
  // Transport:
  //   'sendgrid_env' — SendGrid via the .env SENDGRID_API_KEY (no key to pick)
  //   'mailgun'      — a Mailgun credential stored in the admin
  //   'smtp'         — the .env SMTP mailer
  // 'sendgrid' (a stored SendGrid key) is retired for this feature but still
  // recognised, so a row saved before the change keeps working.
  provider: EmailProvider
  sendgrid_key_id: number | null
  mailgun_key_id: number | null
  // Server-side cap, surfaced so the form can validate against the same bound.
  max_delay_minutes: number
  // Whether SENDGRID_API_KEY is set on the server. False hides the SendGrid
  // option, matching how a provider with no stored keys is hidden. Never
  // carries the key itself.
  sendgrid_env_available: boolean

  // The SendGrid-verified domain the from address should use (read-only hint).
  from_domain: string
  created_at: string
  updated_at: string
}

// One icon in the email's Follow row. `label` is the platform's display name
// (the icon's alt text); `icon_url` is the hosted PNG, null when the platform
// has none and the email shows the name instead.
export interface VerificationPromotionSocialLink {
  platform: string
  label: string
  url: string
  icon_url: string | null
}

export type EmailProvider = 'smtp' | 'sendgrid_env' | 'mailgun' | 'sendgrid'

// Payload for PUT /admin/verification-promotion — every editable field.
export type UpdateVerificationPromotionEmailPayload = Omit<
  VerificationPromotionEmail,
  | 'id'
  | 'from_domain'
  | 'max_delay_minutes'
  | 'sendgrid_env_available'
  // Server-owned catalogue; the editor reads it but never sends it back.
  | 'optional_blocks'
  | 'social_links'
  | 'brand_site_url'
  | 'intro_text_min_size'
  | 'intro_text_max_size'
  | 'intro_text_default_size'
  | 'button_text_min_size'
  | 'button_text_max_size'
  | 'button_text_default_size'
  | 'created_at'
  | 'updated_at'
  // Server-owned: stamped by the activate endpoint, never sent by the editor.
  // A client that could set it could decide who counts as already past the
  // delay.
  | 'activated_at'
  // Read-only mirrors of the targeting, for rendering a selection. The editor
  // posts `country_ids` and `free_spins_type_id` instead.
  | 'countries'
  | 'free_spins_type'
>

/**
 * One attempt to send the post-verification promotion to one subscriber.
 *
 * Fields match VerificationPromotionSendResource.php. The stream's OWN log,
 * separate from `promotion_email_histories`: that table is what the 24-hour
 * dedup reads and carries no stream column, so it cannot answer "what did this
 * stream send".
 */
export type VerificationPromotionSendStatus = 'success' | 'failed'

export interface VerificationPromotionHistoryEntry {
  id: number
  email: string
  /** Null once the subscriber has been deleted — `email` keeps the row readable. */
  newsletter_id: number | null
  /**
   * Which audience the recipient came from.
   *
   * `newsletter` — a subscriber who verified their email address.
   * `registration` — a member who verified their account registration and
   * received the same template after the same delay.
   *
   * A column rather than an inference from `newsletter_id === null`: that null
   * already means "subscriber since deleted", so reusing it would make the
   * history ambiguous exactly where it is read to answer a complaint.
   */
  source: 'newsletter' | 'registration'
  forum_user_id: number | null
  status: VerificationPromotionSendStatus
  error: string | null
  /**
   * A "Send test" from this section rather than a real subscriber's send.
   *
   * Both belong in the log — an operator pressing test wants to see it land —
   * but only one is evidence that a subscriber was mailed, so the table tags it.
   */
  is_test: boolean
  site: { id: number; name: string; domain: string } | null
  site_id: number
  /**
   * WHICH CAMPAIGN SENT IT.
   *
   * Null only on a row whose campaign has since been deleted — the FK nulls
   * rather than cascades, because a send that happened must stay readable after
   * the campaign that made it is gone. The id is given raw beside the name for
   * exactly that case: the screen can still say "#14, deleted" rather than
   * inventing a label.
   */
  template_id: number | null
  template: { id: number; name: string } | null
  /**
   * The delay THIS send was made at, in minutes.
   *
   * Denormalised onto the row when it was written, not read back from the
   * campaign: an operator may change a campaign's delay, and yesterday's
   * history must not change meaning tonight. It is also what tells two rows of
   * one drip sequence apart. Null on rows that predate the column.
   */
  delay_minutes: number | null
  sent_at: string
  created_at: string | null
}
