/**
 * WHO a promotion campaign is aimed at.
 *
 * Identical in both sections — bonus templates and the post-verification
 * promotion — because ONE selector picks between them and has to ask both the
 * same questions. The editor renders one shared panel from this shape.
 *
 * ── TWO EXCLUSIVE PAIRS ────────────────────────────────────────────────────
 *
 *   `default_country` XOR a non-empty `country_ids`
 *   while `for_free_spin_offer`: `all_free_spins_types` XOR `free_spins_type_id`
 *
 * The API refuses both "neither" and "both". Neither is the dangerous one: a
 * campaign with no country targeting looks active and quietly reaches nobody.
 *
 * ── THE TWO PSEUDO-COUNTRIES ───────────────────────────────────────────────
 *
 * `country_ids` may contain the `europe` and `worldwide` rows of the Countries
 * grid, which are not places. Each is a TIER of its own in the selector —
 * exact country, then Europe, then Worldwide, then the Default campaigns — so
 * a campaign written for Germany still beats a Worldwide one for a German
 * reader. They are NOT collapsed: `[Germany, Worldwide]` means Germans match at
 * the exact tier and everybody else at the wildcard tier.
 */
export interface PromotionTargeting {
  /** The fallback campaign: matches when nothing more specific does. */
  default_country: boolean
  /** Present when the campaign's countries were loaded; empty for a default one. */
  country_ids?: number[]
  /** The rows themselves, for printing a selection without holding the grid. */
  countries?: PromotionTargetCountry[]
  /** Aimed at people who signed up through a free-spin offer. */
  for_free_spin_offer: boolean
  /** Within those, any kind of spins rather than one. */
  all_free_spins_types: boolean
  /** The one kind, when it is not "all". Null otherwise. */
  free_spins_type_id: number | null
  /** That type's NAME, when the relation was loaded. */
  free_spins_type?: string | null
  /**
   * Another ACTIVE campaign aimed at exactly the same people, by name, or null.
   *
   * Not an error: both are valid and the selector is deterministic. What it
   * warns about is that one of the two silently never sends — the tie is broken
   * by lowest id, and nothing else on a screen would reveal it.
   */
  overlaps_with?: string | null
}

/** A country as a campaign's targeting panel renders it. */
export interface PromotionTargetCountry {
  id: number
  name: string
  /** `europe` and `worldwide` are the two pseudo-rows — tiers, not places. */
  slug: string
  code: string | null
  image_path: string | null
}

/** What the editor posts. `country_ids` is ignored while `default_country` is on. */
export interface PromotionTargetingPayload {
  default_country?: boolean
  country_ids?: number[]
  for_free_spin_offer?: boolean
  all_free_spins_types?: boolean
  free_spins_type_id?: number | null
}
