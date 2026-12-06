/**
 * Tags on the three GLOBAL address lists — Custom Receivers (Mailgun and
 * SendGrid) and Warmup.
 *
 * Mirrors App\Http\Resources\ReceiverTagResource.
 *
 * WHAT A TAG IS FOR: narrowing a scheduled campaign to part of a list without
 * splitting the list. An import of 20k addresses tagged `black-friday` can be
 * mailed on its own while the rest of the list carries on untouched.
 *
 * WHAT IT IS NOT: not consent, and not a suppression. A tag only ever makes an
 * audience SMALLER — the opt-out list, the shared suppression list, the
 * one-per-day claim and the schedule's own cooldown all still apply on top.
 *
 * Newsletter subscribers are not taggable. They belong to a site and already
 * have one; these three lists are global, which is why they needed a way to be
 * segmented at all.
 */
export interface ReceiverTag {
  id: number
  name: string
  /**
   * The identity. Uniqueness is judged here, not on the name, so renaming a
   * tag never creates a second one and "Black Friday" / "black friday" are the
   * same tag.
   */
  slug: string
  description: string | null
  /** How many addresses of each list carry this tag. Zero is reported, not omitted. */
  counts: {
    mailgun_receivers: number
    sendgrid_receivers: number
    warmup_emails: number
    total: number
  }
  created_at: string | null
  updated_at: string | null
}

/**
 * A tag as a LABEL only — what a screen needs to render a chip.
 *
 * Mirrors the `tags` array of ScheduleSendHistoryResource, which deliberately
 * omits `counts`: how many addresses carry a tag is a question about the tag,
 * not about the row that happens to be wearing it, and reporting it unloaded
 * would publish three zeroes.
 */
export interface ReceiverTagRef {
  id: number
  name: string
  slug: string
}

export interface UpsertReceiverTagPayload {
  name: string
  /** Derived from the name when omitted. */
  slug?: string | null
  description?: string | null
}
