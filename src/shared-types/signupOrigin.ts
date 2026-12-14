/**
 * Which claim an address came from.
 *
 * THE SOURCE OF TRUTH for these names: `specialOfferVisit.ts` builds
 * `VisitIpType` on top of this union rather than restating it, and the backend
 * list is `SpecialOfferVisitIp::SERVER_TYPES`. It lives in its own file, and
 * not inside the visit types, because the visit shapes are admin-only while
 * `community-forum.ts` ships to every public site and needs this one name —
 * see the ADMIN_ONLY list in scripts/sync-shared-types.sh.
 *
 * A Special Offer visit stores every claim as its own row and can be read for
 * provenance afterwards. A newsletter subscriber and a forum member store ONE
 * address each, so the claim has to travel in a column beside it — otherwise
 * the country next to it cannot be interpreted at all.
 */
export type SignupIpSource =
  /**
   * The site's own Next.js server stating who called IT.
   *
   * THE value worth having, and the only one that survives the hop to the API:
   * that hop goes through Cloudflare a second time, and Cloudflare re-states
   * every CF-* header for whoever made the call — which is that same server.
   * Highest priority upstream.
   */
  | 'site_reported'
  /**
   * Nothing claimed anything, so this is whichever peer we happened to be
   * talking to. Behind Cloudflare that is an edge address; behind nothing it
   * is the site's own host. Either way the country beside it names a
   * datacentre, not a person.
   */
  | 'remote_addr'
  // Proxy headers, believed only because the connection came from one of our
  // own proxies (see TrustedProxies). Real, but one hop further from the
  // visitor than the site's own report.
  | 'cf_connecting_ip'
  | 'true_client_ip'
  | 'x_real_ip'
  | 'x_forwarded_for'
  | 'x_client_ip'
  | 'forwarded'

/**
 * Whether an address under this source can be read as the PERSON's.
 *
 * The admin shows the address either way — hiding it would make a
 * misconfigured site indistinguishable from one with no signups — but only
 * presents a country as the subscriber's when something actually claimed it
 * was. `null` (no address recorded at all) is likewise not attributable.
 */
export const ATTRIBUTABLE_IP_SOURCES: readonly SignupIpSource[] = [
  'site_reported',
  'cf_connecting_ip',
  'true_client_ip',
  'x_real_ip',
  'x_forwarded_for',
  'x_client_ip',
  'forwarded',
] as const
