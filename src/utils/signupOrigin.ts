/**
 * Reading "where did this person sign up from" out of two columns.
 *
 * Every screen that shows a signup's address shows it beside a SOURCE, and the
 * source is what decides how the address may be presented — so the rule lives
 * here once rather than in each table's cell markup. See
 * `@shared/types/signupOrigin` for what each source means.
 */
import { ATTRIBUTABLE_IP_SOURCES, type SignupIpSource } from '@shared/types/signupOrigin'

/**
 * Whether this address can be read as the PERSON's own.
 *
 * False for `remote_addr` (nothing claimed anything, so it is whichever peer
 * the API was talking to — behind Cloudflare an edge address, otherwise the
 * site's own host) and for `null` (no address was recorded at all).
 *
 * The address is still shown when this is false. Hiding it would make a site
 * that has stopped forwarding `X-Visitor-IP` look identical to one with no
 * traffic, and that misconfiguration is exactly what an operator needs to see.
 */
export function isAttributable(source: SignupIpSource | null): boolean {
  return source !== null && ATTRIBUTABLE_IP_SOURCES.includes(source)
}

/** A short, plain name for the source — what a badge or a tooltip prints. */
export function sourceLabel(source: SignupIpSource | null): string {
  if (source === null) return 'not recorded'
  if (source === 'site_reported') return 'reported by the site'
  if (source === 'remote_addr') return 'our own connection'

  // The believed proxy headers. Naming the exact header is more use than a
  // category: "cf-connecting-ip" tells an operator which hop stated it.
  return source.replace(/_/g, '-')
}

/**
 * The sentence under the address, explaining what it is worth.
 *
 * Written as a caution for everything that is not the site's own report,
 * because the failure this guards against is silent: a datacentre's country
 * looks exactly like a subscriber's country in a table cell.
 */
export function sourceNote(source: SignupIpSource | null): string {
  switch (source) {
    case 'site_reported':
      return 'The site named the visitor it was serving — this is their own address.'
    case null:
      return 'No address was recorded for this signup. Rows written before the capture existed, and imported addresses, have none.'
    case 'remote_addr':
      return 'Nothing claimed an address, so this is whichever host connected to the API — almost certainly ours, not theirs. Check that the site forwards X-Visitor-IP.'
    default:
      return `Taken from the ${source.replace(/_/g, '-')} header of a connection from one of our own proxies. Real, but one hop further out than the site's own report.`
  }
}

/** `City, Country` — whichever halves are known, or null when neither is. */
export function placeLabel(place: {
  country: string | null
  country_code: string | null
  city: string | null
}): string | null {
  // The NAME when the paid lookup supplied one, else the two-letter code —
  // Cloudflare states the code for free and often arrives first, so a row can
  // legitimately know "DE" and not know "Germany".
  const country = place.country ?? place.country_code
  const parts = [place.city, country].filter((p): p is string => p !== null && p !== '')

  return parts.length === 0 ? null : parts.join(', ')
}
