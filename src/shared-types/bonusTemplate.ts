// ── Bonus Template Builder ──────────────────────────────────────────────────
//
// A campaign: one bonus, one brand, one audience, one delay. The scheduler
// sweeps every minute and mails each eligible address exactly once, ever.
//
// THE TWO FIELDS PEOPLE CONFLATE, stated once here because the whole feature
// turns on it:
//
//   site_id          WHOSE BRAND is on the message — from name, from address,
//                    palette, links, footer. Read from that site's Promotion
//                    Emails row.
//   recipient_scope  WHO RECEIVES it. `all_sites` by default, meaning every
//                    registered site's list, including sites added after the
//                    campaign was written.
//
// So a Winpalack-branded campaign reaches roulettingo's and nongambles'
// subscribers under Winpalack's name. That is the point of it.

/** Which lists a campaign draws from. */
export type BonusTemplateAudience = 'newsletter' | 'users' | 'both'

/** Whether the campaign spans the network or a chosen set of sites. */
export type BonusTemplateScope = 'all_sites' | 'selected_sites'

/**
 * The bonus's fields as they were when the campaign was built or last
 * refreshed — never re-read from the offer on its own.
 *
 * Every key is always present and always a string, possibly empty: a consumer
 * never has to tell "absent" from "blank", and a field added to the offers
 * table later cannot change the shape of a snapshot taken today.
 */
export interface BonusSnapshot {
  title: string
  bonuses: string
  bonus_code: string
  wagering_requirement: string
  min_deposit: string
  max_cashout: string
  expires_at: string
  terms_url: string
  affiliate_url: string
  description: string
  image_path: string
  banner_image: string
}

/**
 * One column of the offer ticket — the boxed callout under the banner.
 *
 * Both halves are required: a value with no label renders as a number
 * floating in a column, which reads as a layout fault rather than as terms.
 */
export interface BonusTemplateOfferTerm {
  label: string
  value: string
}

/**
 * The message, block by block — the same structure the post-verification
 * promotion has. An empty block is not rendered; there is no separate
 * "hidden" flag, so the text is the only thing to keep true.
 *
 * `intro_text` and `secondary_text` honour `**bold**`. Every block accepts
 * `{{placeholders}}`.
 */
export interface BonusTemplateMessage {
  subject: string
  preheader: string | null
  /** Small uppercase line above the heading. */
  eyebrow_text: string | null
  heading: string | null
  /** The paragraph above the banner. What the old free-text body became. */
  intro_text: string | null
  /** The banner. Filled from the chosen bonus's artwork, and editable. */
  hero_image_url: string | null
  /** Where the banner points. Empty falls back to the bonus's own link. */
  hero_url: string | null
  cta_button_text: string | null
  /** Empty falls back to the bonus's own link. */
  cta_button_url: string | null
  /** The ticket's big line — "100 Free Spins". */
  highlight_text: string | null
  offer_terms: BonusTemplateOfferTerm[]
  /** The closing paragraph, under the offer. */
  secondary_text: string | null
}

export interface BonusTemplate extends BonusTemplateMessage {
  id: number
  name: string

  /** The BRANDING site — not the recipients. See the note at the top. */
  site_id: number
  site?: { id: number; name: string; slug: string; domain: string } | null

  bonus_id: number | null
  /** Null once the offer has been deleted; the snapshot still renders. */
  bonus?: {
    id: number
    title: string
    slug: string
    /** Which casino's bonus — titles repeat across brands. */
    casino?: { id: number; name: string } | null
  } | null

  /** The frozen offer, as the `{{bonus_*}}` placeholders will resolve. */
  bonus_snapshot: Partial<BonusSnapshot>
  /**
   * Whether the live offer has moved on since the snapshot was taken — what
   * "Refresh from bonus" is for. Absent means the server was not asked, which
   * is not the same as "fresh".
   */
  bonus_is_stale?: boolean

  from_name: string
  from_email: string

  audience: BonusTemplateAudience
  recipient_scope: BonusTemplateScope
  /** The chosen sites, or empty under `all_sites`. Only when loaded. */
  recipient_site_ids?: number[]

  /** Days after the recipient verified. At least 1. */
  delay_days: number
  /**
   * Whether people who were ALREADY due when the campaign was switched on are
   * mailed. Off means the campaign starts from now and never blasts history.
   */
  include_existing: boolean

  is_active: boolean
  /**
   * The backfill line. With `include_existing` off, nobody whose due time fell
   * before this instant is ever mailed. Re-stamped on every activation, so
   * resuming a paused campaign does not drag in the people who became due
   * while it was off.
   */
  activated_at: string | null

  /** Delivery so far — only when the endpoint counted it (the listing does). */
  sent_count?: number
  failed_count?: number
  queued_count?: number

  created_at: string
  updated_at: string
}

/**
 * The editable form.
 *
 * `is_active` is deliberately absent: activation is its own endpoint, which
 * refuses an incomplete campaign and stamps `activated_at`. A boolean on this
 * form would be a way around both.
 */
export interface UpsertBonusTemplatePayload extends Partial<BonusTemplateMessage> {
  name?: string
  site_id?: number
  bonus_id?: number | null
  from_name?: string
  from_email?: string
  audience?: BonusTemplateAudience
  recipient_scope?: BonusTemplateScope
  /** Sent only under `selected_sites`; omitted leaves the stored list alone. */
  recipient_site_ids?: number[]
  delay_days?: number
  include_existing?: boolean
}

/** What the live-preview pane posts — every copy field optional. */
export interface PreviewBonusTemplatePayload extends Partial<BonusTemplateMessage> {
  site_id: number
  bonus_id?: number | null
  from_name?: string | null
  from_email?: string | null
}

/**
 * "Send test" for a campaign that is not saved yet.
 *
 * The preview payload plus a recipient — the create screen posts exactly what
 * is on screen. `from_email` is REQUIRED here while the preview leaves it
 * optional: the pane can render a From line that is still being typed, a
 * transport cannot send without a real one.
 */
export interface SendTestBonusTemplatePayload extends PreviewBonusTemplatePayload {
  to: string
  name?: string | null
  from_email: string
}

/** A bonus the builder may choose: everything EXCEPT special offers. */
export interface BonusTemplateBonusOption {
  id: number
  title: string
  slug: string
  bonus_category?: { id: number; name: string; slug: string } | null
  casino?: { id: number; name: string } | null
  /**
   * The bonus's own artwork, absolute (banner image, then the square one,
   * then empty). The editor drops it into the campaign's banner field the
   * moment this bonus is picked.
   */
  banner_image_url: string
  bonuses: string | null
  bonus_code: string | null
  wagering_requirement: string | null
  min_deposit: string | null
  max_cashout: string | null
  expires_at: string | null
  /**
   * The CASINO's link for the branding site passed as `site_id`, never the
   * offer's own `affiliate_url` — that is what the campaign sends. Always a
   * string; empty when neither the brand, the casino nor the offer has one.
   */
  affiliate_url: string
  active: boolean
}

export type BonusTemplateSendStatus = 'queued' | 'sent' | 'failed'

/** Which list the address came from. A person can be on both. */
export type BonusTemplateRecipientType = 'newsletter' | 'user'

/**
 * One row of the send log — which is also the CLAIM that makes delivery
 * once-only. Deleting a row re-opens that address for an active campaign.
 */
export interface BonusTemplateSend {
  id: number
  bonus_template_id: number
  template_name?: string | null

  email: string
  recipient_type: BonusTemplateRecipientType
  /** Null once the subscriber or member has been deleted. */
  recipient_id: number | null

  /** Whose brand was on the message... */
  branding_site?: { id: number; name: string } | null
  branding_site_id: number
  /** ...and which site they actually signed up to. These usually differ. */
  source_site?: { id: number; name: string } | null
  source_site_id: number | null

  /** When they verified, and when the delay made them due. */
  anchor_at: string | null
  due_at: string | null

  status: BonusTemplateSendStatus
  error: string | null
  /** SendGrid's own id, for the Activity Feed. */
  provider_message_id: string | null

  sent_at: string | null
  created_at: string
}

/** Sender fields a new campaign is pre-filled from, read from a site. */
export interface BonusTemplateSenderDefaults {
  site_id: number
  from_name: string
  from_email: string
  subject: string
}
