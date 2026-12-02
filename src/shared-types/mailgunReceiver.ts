// Fields match MailgunReceiverResource.php — one address on the Mailgun receiver
// list. Separate from newsletter.ts: that model is per-site with four per-stream
// opt-in tokens; this pool is global to the Mailgun credentials.
//
// The SendGrid receiver list (Custom Receivers → Sendgrid Receivers) returns the
// SAME resource and shape, so these types describe both lists. The two are
// separate tables — a row id means nothing on the other list.
//
// `unsubscribe_token` is deliberately absent. It is a bearer credential and is
// never returned by the API — it exists only inside the emailed link.

import type { ReceiverTag } from './receiverTag'

export type MailgunReceiverSource = 'import' | 'manual'

/**
 * WHOSE list an address came from — the server's `ReceiverSource` enum.
 *
 * A closed set on a NOT NULL column: the field is a send-time filter, and free
 * text would split an audience on a typo. Everything that predates the field is
 * `our_clients`.
 */
export type ReceiverSourceLabel = 'our_clients' | 'external_clients'
export type MailgunSelectionOrder = 'newest' | 'oldest'

export interface MailgunReceiver {
  id: number
  email: string
  name: string | null
  /** HOW the row was created — not where the person came from. See below. */
  source: MailgunReceiverSource
  /**
   * Whose list this address came from. Set per file on import, editable on a
   * receiver, and what a credential targets when it is told which sources to
   * mail. Never null — the column has a database default.
   */
  source_label: ReceiverSourceLabel
  /** When the row was added. Set on every creation path. */
  consent_recorded_at: string | null
  is_active: boolean
  unsubscribed_at: string | null
  last_sent_at: string | null
  sent_count: number
  last_error: string | null
  /**
   * Tags on this address. Present only when the endpoint eager-loaded them;
   * an address with none is the ordinary case, and is reachable by every
   * campaign exactly as it was before tags existed.
   */
  tags?: ReceiverTag[]
  created_at: string
  updated_at: string
}

export interface UpsertMailgunReceiverPayload {
  email: string
  name?: string | null
  source_label?: ReceiverSourceLabel
}

/** Progress row for a queued spreadsheet import, polled until finished_at. */
export interface MailgunReceiverImport {
  id: number
  filename: string
  status: 'queued' | 'running' | 'finished' | 'failed'
  total: number
  imported: number
  duplicates: number
  suppressed: number
  rejected: number
  rejected_rows: string | null
  error: string | null
  finished_at: string | null
}

/**
 * The authored fields behind a credential's message — mirrors
 * MailgunReceiverTemplate::defaults() in the backend.
 *
 * The admin edits these, never HTML: the server renders them into the stored
 * `message_html`, which is why that field is not part of the settings payload.
 * An empty string is the "off switch" for a block — the field keeps no separate
 * visibility flag.
 */
export interface MailgunReceiverTemplate {
  /** Hidden preview line shown under the subject in the inbox list. */
  preheader: string
  heading: string
  /** Greeting line under the heading. `{{name}}` is substituted per receiver. */
  greeting: string
  /** Body copy. `**bold**` is converted; line breaks are kept. */
  intro_text: string
  secondary_text: string
  button_text: string
  button_url: string
  hero_image_url: string
  hero_url: string
  disclaimer_text: string
  /** Free-text footer block, above the identity lines below. */
  footer_text: string
  /** Identity footer, rendered in the same shape as the site promotion email. */
  postal_address: string
  contact_email: string
  copyright_text: string
  /** Wording of the unsubscribe line. The link itself is always appended. */
  unsubscribe_label: string
  button_text_font_size: number
  background_color: string
  heading_color: string
  text_color: string
  secondary_text_color: string
  muted_text_color: string
  button_color: string
  accent_color: string
}

/** A site's promotion template, offered as the starting point for a receiver message. */
export interface MailgunReceiverTemplateSeed {
  subject: string
  template: MailgunReceiverTemplate
  site_name: string | null
}

/**
 * Per-credential targeting. There is no credential picker anywhere in this
 * feature: the settings belong to the credential, so it is always the sender.
 */
export interface MailgunReceiverSettings {
  send_enabled: boolean
  batch_size: number
  selection_order: MailgunSelectionOrder
  /** Null disables the cooldown filter entirely. */
  cooldown_days: number | null
  /**
   * Sources this credential may mail.
   *
   * EMPTY MEANS BOTH — the audience every credential had before this existed,
   * so an untouched credential keeps everyone.
   */
  receiver_sources: ReceiverSourceLabel[]
  message_subject: string | null
  /**
   * Always complete. A credential that has never been configured comes back
   * seeded from `template_source`'s promotion email; a configured one comes back
   * exactly as it was saved.
   */
  message_template: MailgunReceiverTemplate
  /** Name of the site the starting copy came from, or null when there are no sites. */
  template_source: string | null
  last_run_at: string | null
  /** Live figures from the same selector the sending job uses. */
  eligible_count: number
  next_batch_count: number
  /** Non-null when the credential cannot run, with the reason. */
  blocked_reason: string | null
}
