/**
 * The admin's editor for a site's editable copy — the offer pages, the offers
 * listing, and the header, newsletter bar and footer around every page.
 *
 * Mirrors `GET|PUT|DELETE /admin/sites/{site}/offer-page-copy[?casino=<id>]`.
 * The public, resolved shape a storefront renders is `SpecialOfferPageCopy` in
 * `specialOffer.ts`; these two are deliberately different — this one is the raw
 * overrides with their tokens still in place, that one is what a visitor reads.
 */

/** What the form needs to render one field. */
export interface OfferCopyFieldSpec {
  /** The card this field sits under, e.g. "Buttons", "Claim steps". */
  group: string
  /** Names the field for an operator, not for a developer. */
  label: string
  /**
   * The CANONICAL wording — a hint, not a promise. Each site ships its own
   * text for this page, and an untouched key is never published, so what a
   * visitor reads today may differ from this. The screen says so.
   */
  default: string
  /** Tokens this field accepts, e.g. `['{casino}', '{code}']`. */
  tokens: string[]
  /** A textarea rather than a single-line input. */
  multiline: boolean
}

/** One casino in the scope picker. */
export interface OfferCopyCasinoOption {
  id: number
  name: string
  /** How many strings this casino has overridden on this site. */
  overrides: number
}

export interface OfferPageCopyScope {
  site_id: number
  /** null = this site's own wording, which every other casino inherits. */
  casino_id: number | null
  casino_name: string | null
}

export interface OfferPageCopy {
  scope: OfferPageCopyScope
  /**
   * What THIS scope stored, every catalogue key present, `null` where it was
   * never overridden. The form binds here and nowhere else: bind it to the
   * resolved wording and opening a casino would show the site's text as if it
   * had been typed, and the next Save would copy all of it down.
   */
  texts: Record<string, string | null>
  /**
   * What an empty field falls back to — the site-wide value when a casino is
   * selected, and empty for the site scope itself. Shown as placeholder text,
   * so inheritance is visible rather than something to be remembered.
   */
  inherited: Record<string, string>
  catalogue: Record<string, OfferCopyFieldSpec>
  /**
   * The keys the API still refuses at a casino scope — the listing page's.
   * The screen hides them when a casino is picked, rather than offering
   * fields that cannot be saved.
   *
   * The CHROME is no longer among them: a casino's header, newsletter bar and
   * footer apply on that operator's offer pages.
   */
  listing_keys: string[]
  /**
   * The wider set an OLDER backend sent, which also refused the chrome.
   * Optional because the current backend omits it, which is what makes an
   * admin build from before this change fall back to `listing_keys`.
   *
   * @deprecated Remove once no deployed backend still sends it.
   */
  site_only_keys?: string[]
  /** This site's attached casinos, for the scope picker. */
  casinos: OfferCopyCasinoOption[]
}

/** PUT body. Partial: only the keys sent are touched, blank deletes one. */
export interface UpdateOfferPageCopyPayload {
  texts: Record<string, string | null>
}
