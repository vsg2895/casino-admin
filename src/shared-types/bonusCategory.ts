// A kind of bonus — "Special Offers", "No Deposit", "Free Spins".
//
// ONE row drives two surfaces: an entry under the Bonus menu, and a section on
// the home page listing the offers filed under it.
export interface BonusCategory {
  id: number
  name: string
  /**
   * In the public URL (`/bonuses/<slug>`) and every cache key.
   *
   * Minted once from the name and then OWNED BY THE ADMIN: renaming a
   * category never moves it. It changes only when someone types a new one, or
   * clears the field to have it rebuilt — and either way the API leaves a 301
   * behind on every site that publishes the Bonus area.
   */
  slug: string
  description: string | null
  /**
   * Path to the type's SVG icon on the public disk, or null.
   *
   * Resolved against the API origin's /storage mount, exactly like
   * `Category.logo_path` — one resolver serves both. It is the chip artwork in
   * the bonus strip on a site's home page.
   */
  icon_path: string | null
  position: number
  /** Shown on the site. Off removes the menu entry AND the section. */
  active: boolean
  /** Only when the endpoint counted them (the admin list does). */
  offers_count?: number
  created_at: string
  updated_at: string
}

export interface UpsertBonusCategoryPayload {
  name?: string
  /**
   * The public address, written by hand.
   *
   * Saved exactly as typed, underscores included. Send null (or omit it) to
   * have the API build one from the name — which is what the admin's "Build
   * the link from the name" checkbox posts.
   */
  slug?: string | null
  description?: string | null
  /** Stored path from the SVG upload. Explicit null clears the icon. */
  icon_path?: string | null
  position?: number
  active?: boolean
}
