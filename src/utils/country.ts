/**
 * Turning a two-letter country code into something a person reads.
 *
 * Every screen that shows where an address resolved to — the Newsletter and
 * Users signup columns, the Special Offer visit tables — gets the same pair:
 * the flag and the country's full name. The rule lives here once because a
 * code shown in one place and a name in another reads as two different
 * datasets rather than one fact.
 *
 * Nothing here is fetched or bundled: the flag IS a pair of code points, and
 * the names come from the browser's own ICU data.
 */

/**
 * The browser's region names, built once.
 *
 * `fallback: 'code'` means an unknown or malformed code comes back as itself
 * rather than throwing, so a bad row degrades to what we already showed.
 * Guarded because `Intl.DisplayNames` is absent on old engines, where every
 * caller then falls back to the code as well.
 */
const REGION_NAMES: Intl.DisplayNames | null = (() => {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region', fallback: 'code' })
  } catch {
    return null
  }
})()

/**
 * ISO 3166-1 alpha-2 to a flag, by mapping each letter to its regional
 * indicator symbol. No image assets and no network: the pair of code points
 * IS the flag, and a code the font cannot render degrades to two letters
 * rather than a broken image.
 */
export function countryFlag(code: string | null | undefined): string {
  if (!code || !/^[A-Za-z]{2}$/.test(code)) return ''

  return String.fromCodePoint(
    ...code
      .toUpperCase()
      .split('')
      .map((c) => 0x1f1e6 + (c.charCodeAt(0) - 65)),
  )
}

/**
 * The country's full name — "South Africa", not "ZA".
 *
 * `stored` is the name the paid lookup supplied, when the row has one; it wins
 * because it is what the provider actually said. Otherwise the code is
 * expanded locally, which is the common case: Cloudflare states the code for
 * free and arrives first, so most rows know "ZA" and not "South Africa".
 *
 * Returns null when there is nothing at all to show, so a caller can print its
 * own placeholder instead of an empty cell.
 */
export function countryName(
  code: string | null | undefined,
  stored?: string | null,
): string | null {
  const named = (stored ?? '').trim()
  if (named !== '') return named

  if (!code || !/^[A-Za-z]{2}$/.test(code)) return (code ?? '').trim() || null

  const upper = code.toUpperCase()

  return REGION_NAMES?.of(upper) ?? upper
}
