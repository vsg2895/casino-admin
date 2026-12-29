import type { PromotionTargeting, PromotionTargetingPayload } from './promotionTargeting'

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
/**
 * Which list a campaign reaches.
 *
 * `both` is RETIRED — removed from the editor on 2026-12-28, because a template
 * now carries countries and a free-spin type and the two lists answer those
 * from different columns. It stays in the union because campaigns already saved
 * with it keep working and keep the value: the API grandfathers it on edit, so
 * a response can still carry it and a form still has to render it.
 *
 * A NEW campaign targets one list; somebody who wants both duplicates it.
 */
export type BonusTemplateAudience = 'newsletter' | 'users' | 'both'

/** Whether the campaign spans the network or a chosen set of sites. */
export type BonusTemplateScope = 'all_sites' | 'selected_sites'

/**
 * Which SHAPE the message is — the one thing the two kinds of campaign do not
 * share.
 *
 *   single  ONE casino, advertised through the `{{bonus_*}}` placeholders: a
 *           heading, a banner, an offer ticket, one button. The original, and
 *           what every campaign written before this existed still is.
 *   multi   SEVERAL casinos, as a list of rows under the copy — a logo, the
 *           lines of terms an editor wrote, and that casino's own button.
 *
 * Everything AROUND the message is identical: the brand, the sender, the
 * audience, the recipient scope, the delay after verification, the once-ever
 * claim, the send history, activation and pausing. That is why this is a field
 * and not a second feature.
 */
export type BonusTemplateLayout = 'single' | 'multi'

/**
 * One line of terms inside an offer row — "🎁 19% Cashback".
 *
 * The icon is an emoji the operator picks and is optional; the text is the
 * line. They are two fields rather than one string so the renderer can space
 * them apart, and so clearing the icon does not eat the first word.
 *
 * These lines are COPY. `casinos` carries one `bonuses` string and none of the
 * per-campaign terms a newsletter row states, so they cannot be derived —
 * which is also why a row with no lines falls back to the casino's own bonus
 * line rather than to nothing.
 */
export interface BonusTemplateRowLine {
  icon: string
  text: string
}

/**
 * One offer in a `multi` campaign.
 *
 * ── Three of these fields are FROZEN, like the single layout's snapshot ─────
 * `casino_name`, `logo_url` and `url` are resolved from the casino on save and
 * stored here, so a casino renamed or deleted a month later cannot change a
 * message that is halfway through a list. The difference from `bonus_snapshot`
 * is that they are re-resolved on EVERY save: a stale affiliate link is a lost
 * commission and a stale logo is a broken image, and neither is copy.
 *
 * `button_url` is the operator's own override and is kept apart from `url` for
 * exactly that reason — clearing it returns the row to the casino's link.
 */
export interface BonusTemplateRow {
  /** Null for a row written by hand, for a brand this network does not carry. */
  casino_id: number | null
  casino_name: string
  logo_url: string
  /** The casino's headline bonus, frozen as the fallback line. Read-only. */
  bonus?: string
  lines: BonusTemplateRowLine[]
  /** Empty uses the campaign's own row label, then "Play here". */
  button_text: string
  /** Empty uses `url` — this brand's affiliate link for that casino. */
  button_url: string
  /** Resolved on save; what the button points at when `button_url` is empty. */
  url?: string
}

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
 * One footer navigation link. Both halves required, same rule as the ticket.
 */
export interface BonusTemplateFooterLink {
  label: string
  url: string
}

/**
 * Every block an operator may switch OFF while keeping its text.
 *
 * Hiding writes the field's name into `hidden_blocks`; the value itself stays
 * in the database, so restoring a block is a toggle and never a retype. That is
 * also why clearing a field is NOT the way to remove a line — an empty value
 * means "inherit the branding site's", not "show nothing".
 *
 * The opt-out link is deliberately absent and must stay absent: this is
 * marketing mail, and whether the reader can leave is not a layout choice.
 */
export type BonusTemplateOptionalBlock =
  | 'preheader'
  | 'confirmation_text'
  | 'eyebrow_text'
  | 'heading'
  | 'intro_text'
  | 'hero_image_url'
  | 'hero_url'
  | 'top_button_text'
  | 'top_button_url'
  | 'highlight_text'
  | 'offer_terms'
  | 'cta_button_text'
  | 'cta_button_url'
  | 'see_more_button_text'
  | 'see_more_button_url'
  | 'secondary_text'
  | 'disclaimer_text'
  | 'responsible_notice_text'
  | 'footer_tagline'
  | 'footer_links'
  | 'affiliate_disclosure_text'
  | 'reason_text'
  | 'age_disclaimer_text'
  | 'postal_address'
  | 'contact_email'
  | 'email_preferences_label'
  | 'email_preferences_url'
  | 'copyright_text'

/**
 * The palette, one entry per painted surface.
 *
 * `header_color` is deliberately absent: this template has no header band, so
 * a picker for it would paint nothing.
 *
 * Deliberately the same keys the promotion templates use, which is what makes
 * inheritance a plain lookup. Every value is nullable HERE and never null in
 * `BonusTemplateInherited['colors']`: null on the campaign means "use the
 * branding site's", and the resolved map is what the pickers display.
 */
export interface BonusTemplateColors {
  background_color: string | null
  body_background_color: string | null
  heading_color: string | null
  text_color: string | null
  secondary_text_color: string | null
  muted_text_color: string | null
  button_color: string | null
  accent_color: string | null
  footer_background_color: string | null
  footer_text_color: string | null
  footer_link_color: string | null
}

/**
 * The message, block by block — the same field set the post-verification
 * promotion has, which is what this editor is built to match.
 *
 * ── NULL MEANS INHERIT, NOT EMPTY ──────────────────────────────────────────
 * For `postal_address`, `contact_email`, `copyright_text`, `disclaimer_text`,
 * `unsubscribe_label` and every colour, an empty value
 * falls back to the BRANDING site's Promotion Emails row and then to a design
 * default. That is what every campaign did before these fields existed, so an
 * untouched campaign renders exactly as it always has. `inherited` on the
 * record carries what those fallbacks currently resolve to, for the editor to
 * show as placeholder text.
 *
 * To remove a line, hide it (`hidden_blocks`) — clearing it restores the
 * brand's version instead.
 *
 * The rich blocks honour `**bold**`: `intro_text`, `secondary_text`,
 * `disclaimer_text`, `responsible_notice_text`, `footer_tagline` and
 * `affiliate_disclosure_text`. Every block accepts `{{placeholders}}`.
 */
export interface BonusTemplateMessage extends BonusTemplateColors {
  subject: string
  preheader: string | null

  /**
   * One-line strip at the top of the card — the fact, not more marketing.
   *
   * There is NO header band above it: the after-verification promotion opens
   * with a coloured brand strip and this template deliberately does not
   * (2026-12-18). The two are otherwise the same field for field.
   */
  confirmation_text: string | null

  /** Small uppercase line above the heading. */
  eyebrow_text: string | null
  heading: string | null
  /** The paragraph above the banner. What the old free-text body became. */
  intro_text: string | null
  /** The banner. Filled from the chosen bonus's artwork, and editable. */
  hero_image_url: string | null
  /** Where the banner points. Empty falls back to the bonus's own link. */
  hero_url: string | null

  /** The button under the banner. Both halves needed, or it is not drawn. */
  top_button_text: string | null
  top_button_url: string | null

  cta_button_text: string | null
  /** Empty falls back to the bonus's own link. */
  cta_button_url: string | null

  /**
   * The optional "See more" button — the one that points AWAY from the offer.
   *
   * Drawn by BOTH layouts, unlike the two buttons above, which the multi
   * layout omits because its offers are the rows. It sits below the offer (or
   * below the list) and is the campaign's way of sending a reader on to
   * everything else.
   *
   * NO FALLBACK LINK, and that is the difference from every other button here:
   * an empty `see_more_button_url` hides it rather than inheriting the offer's
   * URL, because a "See more" landing on the offer is the CTA above it with a
   * different word on it. Both halves are needed or nothing is drawn.
   */
  see_more_button_text: string | null
  see_more_button_url: string | null

  /**
   * The button's colours.
   *
   * `see_more_button_text_color` is the label AND the outline around it — one
   * value, because a border in a different colour from the word inside reads
   * as a mistake. Null falls back to the palette's accent colour, which is
   * what the button used before these were editable.
   *
   * `see_more_button_color` is the FILL. Null is not a colour: it means no
   * fill, which leaves the outlined button the feature shipped with. Setting
   * it turns the same button solid.
   *
   * Neither is inherited from the branding site — it has no "See more" button
   * to inherit from — so these sit outside the palette, like `row_tile_color`.
   */
  see_more_button_color: string | null
  see_more_button_text_color: string | null
  /** The ticket's big line — "100 Free Spins". */
  highlight_text: string | null
  offer_terms: BonusTemplateOfferTerm[]
  /** The closing paragraph, under the offer. */
  secondary_text: string | null
  /** Fine print about the offer. Empty inherits the branding site's. */
  disclaimer_text: string | null
  /** 18+ / responsible gambling. Rendered in its own ruled block. */
  responsible_notice_text: string | null

  // ── Footer ────────────────────────────────────────────────────────────────
  footer_tagline: string | null
  footer_links: BonusTemplateFooterLink[]
  affiliate_disclosure_text: string | null
  /** Why this message arrived — what keeps a reader off the Spam button. */
  reason_text: string | null
  age_disclaimer_text: string | null
  /** CAN-SPAM requires a real one. Empty inherits the branding site's. */
  postal_address: string | null
  /** A monitored mailbox, rendered as `mailto:`. */
  contact_email: string | null
  /** "Get fewer" beside the opt-out, for a reader who does not want to go. */
  email_preferences_label: string | null
  email_preferences_url: string | null
  copyright_text: string | null
  /**
   * What the opt-out link SAYS. Empty falls back to a casino-aware label,
   * because this stream's opt-out stops ONE brand's campaigns and a bare
   * "Unsubscribe" would promise more than it does.
   */
  unsubscribe_label: string | null

  // ── Typography, in px. Null uses the layout's own 16. ─────────────────────
  intro_text_font_size: number | null
  button_text_font_size: number | null
  /** The optional panel behind the intro. Null genuinely means "no panel". */
  intro_text_background_color: string | null

  // ── The multi-casino layout ───────────────────────────────────────────────
  /**
   * One label for every offer row's button, because in this design they all
   * say the same thing. A row may still override it. Empty renders "Play here"
   * — the one invented default in the feature, because a button with no words
   * is a dead control.
   */
  row_button_text: string | null
  /**
   * The tile behind each logo. Null genuinely means NO tile: most casino marks
   * here are light on black and want one, but a dark square behind a logo that
   * already has a white background is worse than none.
   */
  row_tile_color: string | null

  /** Which optional blocks are switched off. */
  hidden_blocks: BonusTemplateOptionalBlock[]
}

/**
 * What the campaign would render if it overrode nothing — the branding site's
 * values, resolved by the same service the mailer uses.
 *
 * Read-only: the editor shows these as placeholder text and as the colour
 * pickers' starting values, and saves nothing from them unless the operator
 * changes one. Recomputed per branding site, so switching Brand changes it.
 */
export interface BonusTemplateInherited {
  postal_address: string
  contact_email: string
  copyright_text: string
  disclaimer_text: string
  unsubscribe_label: string
  /** Every key non-null here, unlike on the campaign itself. */
  colors: Record<keyof BonusTemplateColors, string>
}

export interface BonusTemplate extends BonusTemplateMessage, PromotionTargeting {
  id: number
  name: string

  /** Which shape the message is. Chosen once, when the campaign is created. */
  layout: BonusTemplateLayout

  /** The BRANDING site — not the recipients. See the note at the top. */
  site_id: number
  site?: { id: number; name: string; slug: string; domain: string } | null

  /** The casino this campaign advertises — its bonus line is the offer. */
  casino_id: number | null
  /** Null once the casino has been deleted; the snapshot still renders. */
  casino?: {
    id: number
    name: string
    slug: string
    /** `casinos.bonuses` — "60% + 260 FS", what the campaign is about. */
    bonuses: string | null
  } | null

  /** The frozen offer, as the `{{bonus_*}}` placeholders will resolve. */
  bonus_snapshot: Partial<BonusSnapshot>
  /**
   * The offer list of a `multi` campaign, as stored. Always an array, never
   * null — the editor iterates it. Empty under the single layout.
   */
  bonus_rows: BonusTemplateRow[]
  /**
   * Whether the live offer has moved on since the snapshot was taken — what
   * "Refresh from bonus" is for. Absent means the server was not asked, which
   * is not the same as "fresh".
   */
  bonus_is_stale?: boolean

  from_name: string
  from_email: string

  /** What an empty field falls back to. Absent when the brand is missing. */
  inherited?: BonusTemplateInherited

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
export interface UpsertBonusTemplatePayload extends Partial<BonusTemplateMessage>, PromotionTargetingPayload {
  name?: string
  layout?: BonusTemplateLayout
  site_id?: number
  casino_id?: number | null
  /**
   * Sent whole on every save of a multi campaign: the rows ARE the form, so a
   * save means "these ones". Omitted leaves the stored list alone.
   */
  bonus_rows?: BonusTemplateRow[]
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
  layout?: BonusTemplateLayout
  casino_id?: number | null
  bonus_rows?: BonusTemplateRow[]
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

/** A casino the builder may choose: the active ones, by name. */
export interface BonusTemplateCasinoOption {
  id: number
  name: string
  slug: string
  /** `casinos.bonuses` — the headline bonus the campaign advertises. */
  bonuses: string | null
  /**
   * The link the campaign will send: this brand's `casino_site` override for
   * the `site_id` passed, else the casino's own. Always a string; empty when
   * neither carries one.
   */
  affiliate_url: string
  /**
   * The casino's own artwork, absolute (banner image, then the square one,
   * then empty). The editor drops it into the campaign's banner field the
   * moment this casino is picked.
   */
  banner_image_url: string
  /**
   * The SQUARE mark, absolute, for a multi-bonus row's logo tile (the square
   * image, then the banner, then empty). The opposite preference to
   * `banner_image_url`, because a 600-wide banner in a 72px tile is a sliver.
   */
  logo_image_url: string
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
