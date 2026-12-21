import client from './client'
import type { ApiResponse } from '@shared/types/api'
import type { OfferPageCopy, UpdateOfferPageCopyPayload } from '@shared/types/offerPageCopy'

/**
 * Every editable string on one site's special-offer pages.
 *
 * `casinoId` narrows the scope to a single operator on that site — BitStarz on
 * betpulsehq. Omit it (or pass null) for the site's own wording, which every
 * casino without a row of its own inherits.
 */
function url(siteId: number, casinoId: number | null): string {
  const base = `/admin/sites/${siteId}/offer-page-copy`
  return casinoId === null ? base : `${base}?casino=${casinoId}`
}

export function getOfferPageCopy(
  siteId: number,
  casinoId: number | null,
): Promise<ApiResponse<OfferPageCopy>> {
  return client.get<ApiResponse<OfferPageCopy>>(url(siteId, casinoId)).then((r) => r.data)
}

/** Partial: only the keys in `payload.texts` are touched, and blank clears one. */
export function updateOfferPageCopy(
  siteId: number,
  casinoId: number | null,
  payload: UpdateOfferPageCopyPayload,
): Promise<ApiResponse<OfferPageCopy>> {
  return client.put<ApiResponse<OfferPageCopy>>(url(siteId, casinoId), payload).then((r) => r.data)
}

/** Drop every override in this scope — the site's, or one casino's. */
export function resetOfferPageCopy(
  siteId: number,
  casinoId: number | null,
): Promise<ApiResponse<OfferPageCopy>> {
  return client.delete<ApiResponse<OfferPageCopy>>(url(siteId, casinoId)).then((r) => r.data)
}
