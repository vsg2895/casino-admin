import client from './client'
import { downloadFile } from './download'
import type { Casino } from '@shared/types/casino'
import type { ApiResponse } from '@shared/types/api'
import type { SimplePaginatedResponse } from '@shared/types/pagination'

export interface CreateCasinoPayload {
  name: string
  // Optional on create (the backend derives it from the name when omitted) and
  // editable thereafter — it is the casino's public URL segment on every site.
  slug?: string
  image_path?: string | null
  banner_image?: string | null
  bonuses?: string | null
  affiliate_url?: string | null
  description?: string | null
  rating?: number
  sort_order?: number
  featured_special_offer_id?: number | null
  meta_title?: string | null
  meta_description?: string | null
  active?: boolean
  category_ids?: number[]
}

export type UpdateCasinoPayload = Partial<CreateCasinoPayload>

export function listCasinos(params?: {
  page?: number
  per_page?: number
  /** Casinos this site publishes but has no own content for yet. */
  missing_for_site?: number
}): Promise<SimplePaginatedResponse<Casino>> {
  return client.get<SimplePaginatedResponse<Casino>>('/admin/casinos', { params }).then((r) => r.data)
}

// Total casinos. A dedicated COUNT on the server, issued separately from the
// listing so the paginated query never carries its weight.
export function countCasinos(params?: { missing_for_site?: number }): Promise<number> {
  return client.get<{ total: number }>('/admin/casinos/count', { params }).then((r) => r.data.total)
}

/**
 * Every casino and the countries attached to it, as a CSV.
 *
 * Takes the SAME filter params the listing and the count take, so the file is
 * the rows on screen — exporting under "Missing custom content for site X"
 * gives those casinos, not all of them.
 */
export function exportCasinoCountries(params?: { missing_for_site?: number }): Promise<void> {
  return downloadFile('/admin/casinos/export', 'casino-countries.csv', params)
}

export function getCasino(id: number): Promise<ApiResponse<Casino>> {
  return client.get<ApiResponse<Casino>>(`/admin/casinos/${id}`).then((r) => r.data)
}

export function createCasino(payload: CreateCasinoPayload): Promise<ApiResponse<Casino>> {
  return client.post<ApiResponse<Casino>>('/admin/casinos', payload).then((r) => r.data)
}

export function updateCasino(id: number, payload: UpdateCasinoPayload): Promise<ApiResponse<Casino>> {
  return client.put<ApiResponse<Casino>>(`/admin/casinos/${id}`, payload).then((r) => r.data)
}

export function deleteCasino(id: number): Promise<void> {
  return client.delete(`/admin/casinos/${id}`).then(() => undefined)
}
