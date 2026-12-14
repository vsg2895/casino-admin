// The admin's Unsubscribes screen reads EVERY opt-out store, not just the
// `unsubscribes` table. Mirrors App\Services\UnsubscribeFeed — see its docblock
// for why the stores are unioned rather than merged into one.

// A site subscriber or member opted out THROUGH one of these templates. The
// send-gate itself is global (any opt-out stops all mail to that address on
// that site); the value records which email prompted it.
export type UnsubscribeTemplateType =
  | 'subscription'
  | 'promotion'
  | 'verify'
  | 'promotion_after_verification'

// The one opt-out that does NOT mean "stop everything".
//
// A bonus email's unsubscribe link is per CASINO: it stops that brand's bonus
// campaigns across every site and leaves the newsletter, promotion, verify and
// after-verification streams running. Stored in `bonus_casino_unsubscribes`,
// gated by that table alone, and reported here so the screen is honest about
// it. One address can hold several of these.
export type UnsubscribeBonusType = 'bonus_casino'

// An address on a global list opted out of THAT list. These people are not
// site subscribers: warmup holds seed mailboxes, the three receiver lists hold
// addresses an operator entered against a sending credential.
export type UnsubscribeListType =
  | 'warmup'
  | 'mailgun_receiver'
  | 'sendgrid_receiver'
  | 'unione_receiver'

export type UnsubscribeType =
  | UnsubscribeTemplateType
  | UnsubscribeBonusType
  | UnsubscribeListType

// Which store the row came from, and therefore how clearing it is carried out.
// `subscriber` covers all four template types — they share one table.
export type UnsubscribeSource = 'subscriber' | UnsubscribeBonusType | UnsubscribeListType

// `receivers` is a filter-only alias for the three credential lists: an
// operator hunting an opt-out does not think in credentials. No row is ever
// LABELLED with it.
export type UnsubscribeFilterType = UnsubscribeType | 'receivers'

// Just enough of the site to name it. The feed cannot eager-load a relation,
// so it reads four columns rather than everything SiteResource returns.
export interface UnsubscribeSite {
  id: number
  name: string
  slug: string
  domain: string
}

// Fields match UnsubscribeResource.php.
export interface Unsubscribe {
  // Unique across the feed. `id` is the id in the row's OWN store and repeats
  // across the others, so every request that names a row names this instead.
  key: string
  source: UnsubscribeSource
  id: number
  // Null for the receiver lists: they belong to a sending credential, not to a
  // site. A warmup address is attributed to the site whose template it last
  // received.
  site_id: number | null
  site: UnsubscribeSite | null
  email: string
  type: UnsubscribeType
  unsubscribed_at: string
}
