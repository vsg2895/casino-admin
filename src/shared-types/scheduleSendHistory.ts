// Fields match ScheduleSendHistoryResource.php — one row of Email History →
// Schedules: an address a schedule sent to, skipped or failed on.

import type { ScheduleAudience, ScheduleProvider } from './emailSchedule'
import type { ReceiverTagRef } from './receiverTag'

export type ScheduleSendStatus = 'sent' | 'failed' | 'skipped'

export interface ScheduleSendHistory {
  id: number
  /** Null once the schedule is deleted; the row keeps its name. */
  email_schedule_id: number | null
  schedule_name: string | null
  site_id: number
  site_name?: string | null
  audience: ScheduleAudience
  audience_label: string
  /**
   * The tags the recipient carries RIGHT NOW, alphabetical — not a snapshot of
   * what it carried when the message went out.
   *
   * Empty for a newsletter row (subscribers belong to a site and are not
   * taggable), for an address nobody has tagged, and for one that has since
   * been deleted, because deleting an address removes its tag links.
   */
  tags: ReceiverTagRef[]
  email: string
  /**
   * WHICH template was sent, as the key the send path and the daily unique
   * index are keyed on: `promotion` | `subscribe` | `verify` | `custom`.
   *
   * Do not render this. It is the identifier, not the name — capitalising it
   * shows "Subscribe" for the Subscription email and "Custom" for a Custom HTML
   * send. Use `template_label`.
   */
  template: string
  /**
   * The same template IN WORDS — "Promotion email", "Subscription email",
   * "Verify email", "Custom HTML" — resolved server-side from the one catalogue
   * the schedule form and the send path also read, exactly as `audience_label`
   * is. A row carrying a template this build does not know falls back to its
   * own key rather than to a default label.
   */
  template_label: string
  provider: ScheduleProvider
  /** The email config used, as named when it sent, e.g. "SendGrid · Main key". */
  credential_label: string
  from_address: string | null
  status: ScheduleSendStatus
  /** Only on failed rows. */
  error: string | null
  sent_at: string
  sent_date: string
}

/** A schedule that appears in the history — the Schedule filter's options. */
export interface ScheduleHistorySchedule {
  id: number
  name: string
}
