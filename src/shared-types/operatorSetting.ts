/**
 * The parent brand every site in this network is operated by.
 *
 * ONE global row — there is no site id anywhere in this file. Per-site branding
 * is unchanged and lives on `Site`; what this adds is the company behind it and
 * the single domain every verify link resolves on.
 *
 * A site's own override of the operated-by line is NOT here: it is
 * `Site.operator_line_mode`, because it belongs to the site.
 */
export interface OperatorSetting {
  id: number

  /** As stored. Empty is allowed and means "fall back to the default". */
  operator_name: string
  /** Bare host, no scheme and no path, e.g. 'winpalack.com'. */
  operator_domain: string
  /**
   * The real postal address for the identity line in email.
   *
   * Empty until somebody fills it in — deliberately, because the templates used
   * to carry a made-up address and an invented identity line is worse than
   * none. `{{operator_address}}` renders empty, and the line's separators are
   * tidied so nothing is left dangling.
   */
  operator_address: string
  /** Network-wide switch for "{site} is operated by {operator}.". */
  operator_line_enabled: boolean

  /**
   * What a template will actually render, resolved server-side.
   *
   * Sent alongside the stored values so the screen can show the effect of a
   * blank field without re-implementing the coalescing rules.
   */
  resolved: {
    operator_name: string
    operator_domain: string
    operator_address: string
    /** The verify URL shape, built with a dummy token. */
    verify_url_sample: string
    /** The operated-by line, with a stand-in site name. */
    operator_line_sample: string
  }

  updated_at: string | null
}

/** Every field is optional: the form PUTs only what it edits. */
export interface UpdateOperatorSettingPayload {
  operator_name?: string
  operator_domain?: string
  /**
   * Null clears it. The form sends null rather than '' for an empty box, so the
   * column reads as unset rather than as an address of zero length — and the
   * screen can tell the operator the real address is still missing.
   */
  operator_address?: string | null
  operator_line_enabled?: boolean
}
