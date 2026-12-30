import type { Casino } from './casino'
import type { ResolvedSeo } from './seo'

// Fields match SpecialOfferResource.php. A Special Offer belongs to a Casino.
export interface SpecialOffer {
  id: number
  casino_id: number
  casino?: Casino
  /**
   * Which section of the Bonus area this offer appears in. Null is valid —
   * an uncategorised offer still shows on the Special Offers page, it just
   * has no section on the home page.
   *
   * SpecialOfferResource has always returned this; the type simply never declared
   * it, so the admin's edit form had no way to know the field existed and
   * quietly dropped it on every load — which then posted null back and
   * detached the offer on the next save.
   */
  bonus_category_id: number | null
  /**
   * The bonus type's slug — "special-offers", "free-spins", …
   *
   * The front end decides which bonuses carry a Claim call to action from this,
   * never from the id: ids differ between environments, the slug does not.
   * Null when the offer is filed under no type.
   */
  bonus_category_slug: string | null
  /**
   * The type's name, as an editor wrote it — "Free Spins", "Tournament".
   *
   * The label a reader sees. Never derived from the slug: a renamed type would
   * keep its old slug (it is in the URL and in every cache key) and the derived
   * label would quietly go stale.
   */
  bonus_category_name: string | null
  title: string
  /**
   * The ADMIN'S OWN label for this offer — never published.
   *
   * `title` is written for a visitor ("100 Free Spins In Bitstarz Casino") and
   * stays that way on every public surface. This is the handle the person
   * managing fifty of them gives the row, and the admin shows it in place of
   * the title in its list.
   *
   * OPTIONAL because the key is absent from every public payload:
   * SpecialOfferResource adds it only when no site is bound to the request. A
   * site therefore never receives it, and no public site should read it.
   */
  name?: string | null
  slug: string
  image_path: string | null
  banner_image: string | null
  bonuses: string | null
  affiliate_url: string | null
  /** This site's own text where it has one, else the default (SiteContentResolver). */
  description: string | null
  /**
   * Finished page meta. On the public API: this site's value, else the
   * default, else "{title} – {casino}" and a description snippet — never
   * empty. In the admin: the raw default values the edit form saves.
   */
  meta_title: string | null
  meta_description: string | null
  rating: number
  sort_order: number
  active: boolean
  created_at: string
  /** The later of the offer's change and this site's override. */
  updated_at: string
  /** Server-resolved SEO: stored meta (site's, else default), else the site pattern. */
  seo?: ResolvedSeo
  /**
   * Whether this offer's page may be indexed on THIS site: false when the
   * offer is noindexed, the site set Noindex, or the site hides pages without
   * its own text (SiteContentResolver). The page's robots tag and the sitemap
   * both read it, so they cannot disagree.
   *
   * NOT the same as `active`: an inactive offer is hidden for a different
   * reason and its page serves the stricter `index: false, follow: false`.
   */
  is_indexable: boolean
  /** Structured bonus terms. Additive — `bonuses` stays the scannable headline. */
  terms?: SpecialOfferTerms
  /**
   * Editable page copy, already resolved for this offer on this site. Present
   * on the DETAIL endpoint only — see `SpecialOfferPageCopy`.
   */
  page_copy?: SpecialOfferPageCopy
  /**
   * FREE SPINS — present on ADMIN responses only, and nothing public renders it.
   *
   * These decide which promotion template somebody who subscribes from this
   * offer's page receives. The API attaches them only when it has eager-loaded
   * the type relation, which only the admin controller does, so a public payload
   * carries neither key and is byte-identical to what it was before the feature
   * existed. Optional here for exactly that reason.
   *
   * The pair is only meaningful while `bonus_category_slug` is `special-offers`:
   * the admin hides it elsewhere and the API clears it. `is_free_spin_offer`
   * true always comes with a non-null `free_spins_type_id` — the API refuses to
   * store one without the other.
   */
  is_free_spin_offer?: boolean
  free_spins_type_id?: number | null
  /** The type's NAME, so a list can print it without loading the type table. */
  free_spins_type?: string | null
}

/**
 * Every string on the offer page an admin may rewrite.
 *
 * The scope is (site, casino): the casino's own wording on this domain, over
 * this site's default, and BitStarz on one site can read differently from
 * BitStarz on another.
 *
 * Two of these keys are produced by the server from a pair of alternates, so a
 * page never has to know the alternate exists:
 *
 *   step_three_*  the bonus-code wording when the offer carries a code
 *   claim_cta     the short label when the bonus headline does not fit a button
 */
export type OfferCopyKey =
  | 'sticky_cta'
  | 'claim_cta'
  | 'microcopy_deposit'
  | 'microcopy_tail'
  | 'breadcrumb_home'
  | 'breadcrumb_offers'
  | 'hero_offer_by'
  | 'expired_note'
  | 'expired_link'
  | 'no_link_note'
  | 'bonus_line'
  | 'claim_heading'
  | 'step_one_title'
  | 'step_one_body'
  | 'step_two_title'
  | 'step_two_body'
  | 'step_three_title'
  | 'step_three_body'
  | 'terms_heading'
  | 'terms_offer_by'
  | 'terms_label_wagering'
  | 'terms_label_min_deposit'
  | 'terms_label_max_cashout'
  | 'terms_label_bonus_code'
  | 'about_heading'
  | 'review_link'
  | 'more_heading'
  | 'more_show_all'
  | 'more_card_cta'
  | 'footer_note'
  | 'listing_title'
  | 'listing_intro'
  | 'listing_empty'
  // ── The site chrome, on every page ───────────────────────────────────────
  | 'logo_tagline'
  | 'nav_casinos'
  | 'nav_offers'
  | 'nav_categories'
  | 'nav_all_casinos'
  | 'nav_all_offers'
  | 'newsletter_title'
  | 'newsletter_subtitle'
  | 'newsletter_placeholder'
  | 'newsletter_email_label'
  | 'newsletter_button'
  | 'newsletter_checking'
  | 'newsletter_success'
  | 'newsletter_success_no_email'
  | 'newsletter_error'
  | 'footer_tagline'
  | 'footer_follow_us'
  | 'footer_explore_heading'
  | 'footer_legal_heading'
  | 'footer_policies_heading'
  | 'footer_cookie_settings'
  | 'footer_responsibly_lead'
  | 'footer_disclaimer'
  | 'footer_copyright'
  | 'footer_postal_address'
  | 'footer_age_badge'
  | 'footer_link_about'
  | 'footer_link_contact'
  | 'footer_link_privacy_policy'
  | 'footer_link_terms'
  | 'footer_link_cookie_policy'
  | 'footer_link_disclaimer'
  | 'footer_link_responsible_gambling'
  | 'footer_link_affiliate_disclosure'
  | 'footer_link_aml_policy'
  | 'footer_link_kyc_policy'
  | 'footer_link_editorial_policy'

/**
 * ONLY KEYS SOMEBODY OVERRODE ARE PRESENT, and that absence is the contract.
 *
 * Each site ships its own wording for this page, and those sentences differ —
 * one says "View offer \u2192", another "See the bonus". If the API resolved every
 * key to one canonical default, shipping this feature would flatten 14 sites
 * onto a single voice. So a page reads every string as
 *
 *   copy?.about_heading ?? 'About this offer'
 *
 * where the right-hand side is that page's own text. An unreachable API, or
 * one deployed before this field existed, is therefore indistinguishable from
 * "nobody has overridden anything", which is exactly right.
 *
 * Tokens (`{casino}`, `{code}`, `{bonus}`, `{bonuses}`, `{min_deposit}`,
 * `{bonus_type}`, `{site}`) are already substituted.
 */
export type SpecialOfferPageCopy = Partial<Record<OfferCopyKey, string>>

/**
 * The /special-offers LISTING page's copy, from
 * `GET /special-offers/page-copy`.
 *
 * Site-scoped only — the listing shows many casinos at once, so there is no
 * casino whose wording it could carry. Same contract as the offer payload:
 * only overridden keys are present, `{}` means nobody has changed anything,
 * and the page falls back to its own headings.
 *
 * Its own endpoint rather than a key on the listing response, because a
 * listing with no offers still needs its empty-state line and an array of
 * offers cannot carry one.
 */
export type SpecialOfferListingCopy = Partial<
  Pick<SpecialOfferPageCopy, 'listing_title' | 'listing_intro' | 'listing_empty'>
>

/** The chrome keys, as the root layout groups them. */
export type SiteChromeNavKey =
  | 'logo_tagline'
  | 'nav_casinos'
  | 'nav_offers'
  | 'nav_categories'
  | 'nav_all_casinos'
  | 'nav_all_offers'

export type SiteChromeNewsletterKey =
  | 'newsletter_title'
  | 'newsletter_subtitle'
  | 'newsletter_placeholder'
  | 'newsletter_email_label'
  | 'newsletter_button'
  | 'newsletter_checking'
  | 'newsletter_success'
  | 'newsletter_success_no_email'
  | 'newsletter_error'

export type SiteChromeFooterKey =
  | 'footer_tagline'
  | 'footer_follow_us'
  | 'footer_explore_heading'
  | 'footer_legal_heading'
  | 'footer_policies_heading'
  | 'footer_cookie_settings'
  | 'footer_responsibly_lead'
  | 'footer_disclaimer'
  | 'footer_copyright'
  | 'footer_postal_address'
  | 'footer_age_badge'
  | 'footer_link_about'
  | 'footer_link_contact'
  | 'footer_link_privacy_policy'
  | 'footer_link_terms'
  | 'footer_link_cookie_policy'
  | 'footer_link_disclaimer'
  | 'footer_link_responsible_gambling'
  | 'footer_link_affiliate_disclosure'
  | 'footer_link_aml_policy'
  | 'footer_link_kyc_policy'
  | 'footer_link_editorial_policy'

/**
 * The header, newsletter bar and footer's copy, from `GET /site-copy`.
 *
 * Read by the ROOT LAYOUT, so it reaches every page on the site — not only the
 * offer pages. Site-scoped only: the footer under a BitStarz offer is the same
 * footer as the one on the home page, so there is no casino whose wording it
 * could carry.
 *
 * Same contract as everything else in this feature: only overridden keys are
 * present, `{}` means nobody has changed anything, and the layout falls back to
 * the strings in its own `copy.ts`. That fallback is what keeps each domain's
 * footer reading differently from its siblings'.
 *
 * `{site}` is already substituted. `{year}` is NOT — the page replaces it at
 * render, so an hour of ISR cannot print last year's into January.
 */
export type SiteChromeCopy = Partial<
  Record<SiteChromeNavKey | SiteChromeNewsletterKey | SiteChromeFooterKey, string>
>

/**
 * The terms a player needs before depositing.
 *
 * Every field is nullable — an offer with none renders exactly as it always did.
 *
 * The money fields are STRINGS, not numbers: a decimal carries no currency and
 * these offers run in EUR, USD and crypto, so "20" beside a bonus is either
 * meaningless or read as the wrong currency. Operators also state ranges
 * ("€20, €50 by wire"), which a number cannot hold.
 */
export interface SpecialOfferTerms {
  /** e.g. "35x (D+B)" — the multiplier and its base are one statement. */
  wagering_requirement: string | null
  min_deposit: string | null
  max_cashout: string | null
  bonus_code: string | null
  /** The operator's own full terms. Rendered beside the CTA, never as fine print. */
  terms_url: string | null
  /** ISO date (YYYY-MM-DD), or null when the offer has no stated end. */
  expires_at: string | null
  /**
   * Resolved server-side so every site agrees on what "expired" means instead of
   * each comparing dates in its own timezone. An expired offer is already
   * excluded from every listing; this flag is for the detail page, which still
   * resolves by direct link and must render it as not claimable.
   */
  expired: boolean
}
