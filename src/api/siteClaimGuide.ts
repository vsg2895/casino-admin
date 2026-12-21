import client from './client'
import type { ApiResponse } from '@shared/types/api'
import type { SiteClaimGuide, SiteClaimGuideFields } from '@shared/types/siteClaimGuide'

/**
 * One site's "Claim it in 3 steps" block on the special-offer page.
 *
 * Read and written as one set — nine short strings an editor tunes together.
 * Every field is nullable; `null` means "keep the shipped default", which is
 * why the response also carries `defaults` for the form to show as placeholder
 * text.
 */
export function getClaimGuide(siteId: number): Promise<ApiResponse<SiteClaimGuide>> {
  return client.get<ApiResponse<SiteClaimGuide>>(`/admin/sites/${siteId}/claim-guide`).then((r) => r.data)
}

export function updateClaimGuide(
  siteId: number,
  fields: SiteClaimGuideFields,
): Promise<ApiResponse<SiteClaimGuide>> {
  return client
    .put<ApiResponse<SiteClaimGuide>>(`/admin/sites/${siteId}/claim-guide`, fields)
    .then((r) => r.data)
}

/** Drop every override on this site and go back to the shipped wording. */
export function resetClaimGuide(siteId: number): Promise<ApiResponse<SiteClaimGuide>> {
  return client.delete<ApiResponse<SiteClaimGuide>>(`/admin/sites/${siteId}/claim-guide`).then((r) => r.data)
}
