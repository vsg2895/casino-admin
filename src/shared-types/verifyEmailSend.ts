// The verify-email send log — the double opt-in confirmations.
//
// The first email a subscriber ever receives, and the one that decides whether
// they are verified at all. Shaped identically to the post-verification history
// it sits beside in Email History, so one screen reads both.

export type VerifyEmailSendStatus = 'success' | 'failed'

export interface VerifyEmailSend {
  id: number
  email: string
  /** Null once the subscriber has been deleted — `email` keeps the row readable. */
  newsletter_id: number | null
  status: VerifyEmailSendStatus
  error: string | null
  /** A "Send test" from the Verify Email screen, not a subscriber's confirmation. */
  is_test: boolean
  site: { id: number; name: string; domain: string } | null
  site_id: number
  /**
   * WHICH TEMPLATE SENT IT — always "Verify email".
   *
   * A constant, because this stream has no choice to record: every send renders
   * the site's verify template, of which there is exactly one. It is published
   * rather than typed into the screen because a Schedule Setting can send this
   * same template, and the two logs must not name it two different ways — both
   * read `EmailSchedule::TEMPLATE_LABELS`.
   */
  template_label: string
  /**
   * That template's subject, which is the only thing that tells one site's
   * verify email from another's — the template carries no name.
   *
   * READ LIVE, NOT FROZEN AT SEND TIME. The row has no subject column, so a
   * template edited since reports its CURRENT subject against old rows; the
   * screen labels it as current for that reason. Null for a site whose template
   * has never been materialised, and for a send whose site is gone.
   */
  template_subject: string | null
  sent_at: string
  created_at: string | null
}

export interface VerifyEmailSendFilters {
  page?: number
  per_page?: number
  search?: string
  site_id?: number
  status?: VerifyEmailSendStatus
  /** `YYYY-MM-DD`, inclusive. */
  sent_from?: string
  sent_to?: string
}
