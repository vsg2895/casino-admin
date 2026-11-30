// Fields match SiteEmailTemplateResource.php exactly.
// All text fields support placeholders: {{site_name}}, {{site_url}}, {{email}},
// {{year}}, {{unsubscribe_url}}. Body fields (intro/offer/spam/footer notes)
// additionally support a minimal **bold** syntax.
export interface SiteEmailTemplate {
  id: number
  site_id: number
  from_name: string
  from_email: string
  subject: string
  header_title: string | null
  header_subtitle: string | null
  heading: string | null
  intro_text: string | null
  offer_text: string | null
  spam_notice: string | null

  /**
   * Optional call-to-action button, rendered after the body copy.
   *
   * Both `button_text` and `button_url` must be set for it to appear — a
   * label with no destination renders nothing rather than a dead control.
   */
  button_text: string | null
  button_url: string | null
  /** Hex. Falls back to `accent_color` when null. */
  button_color: string | null
  /** Pixels, 12–32. Falls back to 16 when null. */
  button_font_size: number | null
  /**
   * READ-ONLY, derived from `button_color`'s luminance on the server. Black
   * or white, whichever passes contrast — it is not stored and not editable,
   * so sending it back changes nothing.
   */
  button_text_color?: string
  footer_note: string | null
  unsubscribe_label: string
  copyright_text: string | null
  accent_color: string
  active: boolean
  // The SendGrid-verified domain the from address must use (read-only hint).
  from_domain: string
  created_at: string
  updated_at: string
}

// Payload for PUT /admin/sites/{id}/email-template — every editable field.
/**
 * `button_text_color` is omitted on purpose: the server derives it from
 * `button_color` and ignores anything sent for it, so including it in an
 * update payload would be a field the form maintains and nothing reads.
 */
export type UpdateSiteEmailTemplatePayload = Omit<
  SiteEmailTemplate,
  'id' | 'site_id' | 'from_domain' | 'created_at' | 'updated_at' | 'button_text_color'
>
