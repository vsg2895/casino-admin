/**
 * A kind of free-spin offer — "100 free spins", "50 free spins".
 *
 * WHAT IT IS FOR. Three things point at one of these rows and that shared
 * identity is the whole reason it is a table rather than a string:
 *
 *   a SPECIAL OFFER marked "Is Free Spin Offer" — what it gives;
 *   a SUBSCRIBER's snapshot — what they were promised when they signed up from
 *   that offer's page;
 *   a PROMOTION TEMPLATE — which of them it is aimed at.
 *
 * So a rename reaches all three at once, and targeting can compare them by id
 * instead of by spelling.
 *
 * ADMIN ONLY. No public endpoint returns a free-spin type: it is internal
 * targeting data, never rendered on a site.
 */
export interface FreeSpinsType {
  id: number
  /**
   * Unique, and enforced in the database.
   *
   * Two types called "100 free spins" are indistinguishable on every screen
   * that shows one, so an operator picking from a dropdown could not know which
   * offer or template pointed at which.
   */
  name: string
  /** What the type means, for whoever has to pick it a year from now. */
  description: string | null
  /**
   * What is currently pointing at this type: a label per KIND of reference,
   * with how many. Empty means nothing references it and it is free to delete.
   *
   * A breakdown rather than one total, because "in use" is not actionable and
   * "3 special offers, 1 bonus template" says where to go. The list uses it to
   * disable the delete button before anybody presses it; the API refuses the
   * delete anyway (409), and the database refuses it after that.
   */
  references: Record<string, number>
  created_at: string
  updated_at: string
}

export interface UpsertFreeSpinsTypePayload {
  name?: string
  description?: string | null
}
