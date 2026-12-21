/**
 * The admin's editor for one site's "Claim it in 3 steps" block.
 *
 * Mirrors `GET|PUT /admin/sites/{site}/claim-guide`. The public, resolved shape
 * a storefront renders is `SpecialOfferClaimGuide` in `specialOffer.ts` — these
 * two are deliberately different: this one is the raw overrides, placeholders
 * and all, and that one is what a visitor reads.
 */

/** The nine editable fields, keyed exactly as the API returns them. */
export interface SiteClaimGuideFields {
  heading: string | null
  step_one_title: string | null
  step_one_body: string | null
  step_two_title: string | null
  step_two_body: string | null
  step_three_title: string | null
  step_three_body: string | null
  /** Step 3 when the offer HAS a bonus code; carries `{code}`. */
  code_step_title: string | null
  code_step_body: string | null
}

/** One resolved step in the preview. */
export interface SiteClaimGuidePreviewStep {
  title: string
  body: string
}

export interface SiteClaimGuidePreview {
  heading: string
  steps: SiteClaimGuidePreviewStep[]
}

export interface SiteClaimGuide {
  /**
   * What this site OVERRODE. `null` means the field was never changed and the
   * default applies — the form must bind to this and not to the resolved
   * wording, or opening the screen and pressing Save would turn every default
   * into an override and freeze it.
   */
  fields: SiteClaimGuideFields
  /**
   * The shipped wording, same keys. Shown as placeholder text, so the field an
   * operator is about to clear tells them what will take its place.
   */
  defaults: Record<keyof SiteClaimGuideFields, string>
  /**
   * Both third-step variants, resolved against a sample casino and code, so
   * `{casino}` and `{code}` can be seen without opening a site.
   */
  preview: {
    without_code: SiteClaimGuidePreview
    with_code: SiteClaimGuidePreview
  }
}
