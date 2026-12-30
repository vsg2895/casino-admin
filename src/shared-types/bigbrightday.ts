/**
 * Big Bright Day — the events company that replaced the bigbrightday.com
 * casino site on 2026-12-30.
 *
 * NOTHING HERE TOUCHES THE CASINO TYPES, and that mirrors the backend: its
 * subscribers live in `bbd_subscribers`, not in `newsletters`, so no casino
 * sending stream can reach them. Keeping the types apart as well means a
 * screen cannot accidentally be fed one list while claiming to show the other.
 *
 * Source of truth: `shared/types/`. Run `./scripts/sync-shared-types.sh` after
 * editing, then `cd admin && npm run build`.
 */

/** The four buckets the subscribe form offers, and the only values `type` takes. */
export type BbdInterest = 'Public' | 'Family' | 'Music' | 'Business'

export type BbdEventStatus = 'draft' | 'published' | 'cancelled'

export interface BbdEvent {
  id: number
  title: string
  /** In the public path and in every link already emailed — never edited. */
  slug: string
  type: string
  description: string | null
  /** ISO-8601 with offset. */
  starts_at: string
  /** `null` means "venue to be confirmed", which is a real state, not a gap. */
  venue: string | null
  image_url: string | null
  status: BbdEventStatus
  cancelled: boolean
  announced_at: string | null
  /**
   * Whether an `Event` JSON-LD block may be emitted. Decided by the API
   * because the rule — schema.org needs a location — is about the DATA, and a
   * site working it out for itself is one that gets it wrong on the next copy.
   */
  has_structured_data: boolean
}

export interface BbdEventPayload {
  title: string
  type: string
  description: string | null
  starts_at: string
  venue: string | null
  image_path: string | null
  status: BbdEventStatus
}

export type BbdSubscriberStatus = 'pending' | 'confirmed' | 'unsubscribed'

export interface BbdSubscriber {
  id: number
  email: string
  interests: string[]
  status: BbdSubscriberStatus
  verified_at: string | null
  unsubscribed_at: string | null
  /** The sentence this person ticked, verbatim. The evidence the list rests on. */
  consent_text: string
  consent_at: string
  consent_ip: string | null
  created_at: string | null
}

export interface BbdSubscriberCounts {
  total: number
  confirmed: number
  pending: number
  unsubscribed: number
}

export interface BbdEnquiry {
  id: number
  name: string
  email: string
  event_type: string | null
  preferred_date: string | null
  message: string
  handled_at: string | null
  created_at: string | null
}

export interface BbdEnquiryCounts {
  total: number
  unhandled: number
}

/** Whether the isolated Big Bright Day mailer can send at all. */
export interface BbdMailerReadiness {
  ready: boolean
  /** One sentence per missing piece, written to be shown to an operator. */
  problems: string[]
}

/** Everything the Announce screen needs BEFORE the irreversible press. */
export interface BbdAnnouncement {
  event_id: number
  kind: 'announcement' | 'reminder'
  announceable: boolean
  /** Why not, in words an operator can act on. `null` when it can be sent. */
  why_not: string | null
  recipient_count: number
  already_sent: number
  announced_at: string | null
  mailer: BbdMailerReadiness
}

export interface BbdPreview {
  ok: boolean
  html: string
  subject: string
  /** The real subscriber it was rendered for, or `null` when a stand-in was used. */
  rendered_for: string | null
  uses_stand_in: boolean
}
