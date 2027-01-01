// Casino-listing facets. Which are offered and in what order is admin-editable
// (facet_configs); the facet KEYS are code, because each needs a query behind it.
//
// A facet with no values is NEVER returned, regardless of configuration. That is
// what stops the site rendering a filter where every choice returns nothing —
// so currency, licence, payment method and provider appear on their own as the
// operator profiles get populated, with no switch to flip later.
//
// `/casinos/facets?category=<slug>` scopes the VALUES to one category, and drops
// the Category facet from the answer. Inside a category the unscoped set would
// offer a currency no casino on that page banks in — the same broken promise one
// level deeper.

export type FacetKey = 'category' | 'country' | 'currency' | 'licence' | 'payment_method' | 'provider'

export interface FacetValue {
  /** What goes in the query string. */
  value: string
  label: string
  /** Casinos on this site matching it — never 0, or the value would be omitted. */
  count: number
}

export interface Facet {
  facet: FacetKey
  /** Site override, falling back to the built-in wording. */
  label: string
  values: FacetValue[]
}
