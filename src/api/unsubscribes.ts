import client from './client'
import { downloadFile } from './download'
import type { SimplePaginatedResponse } from '@shared/types/pagination'
import type { Unsubscribe, UnsubscribeFilterType } from '@shared/types/unsubscribe'

export interface UnsubscribeFilters {
  page?: number
  site_id?: number
  type?: UnsubscribeFilterType
  search?: string
}

export function listUnsubscribes(params?: UnsubscribeFilters): Promise<SimplePaginatedResponse<Unsubscribe>> {
  return client.get<SimplePaginatedResponse<Unsubscribe>>('/admin/unsubscribes', { params }).then((r) => r.data)
}

// Total matching the current filters. A dedicated COUNT on the server, issued
// separately from the listing so the paginated query never carries its weight.
export function countUnsubscribes(params?: Omit<UnsubscribeFilters, 'page'>): Promise<number> {
  return client
    .get<{ total: number }>('/admin/unsubscribes/count', { params })
    .then((r) => r.data.total)
}

export function exportUnsubscribes(params?: Omit<UnsubscribeFilters, 'page' | 'search'>): Promise<void> {
  const query = new URLSearchParams()
  if (params?.site_id) query.set('site_id', String(params.site_id))
  if (params?.type) query.set('type', params.type)
  const qs = query.toString()
  return downloadFile(`/admin/unsubscribes/export${qs ? `?${qs}` : ''}`, 'unsubscribes.csv')
}

// `key` is `source:id` — see the Unsubscribe type. An opt-out lives in the
// store its list owns, so the key is what says which one to clear.
export function deleteUnsubscribe(key: string): Promise<void> {
  return client.delete(`/admin/unsubscribes/${encodeURIComponent(key)}`).then(() => undefined)
}

/**
 * Clear many opt-outs at once.
 *
 * Two modes, never both: the rows the operator ticked, or everything the
 * current filters match. The second sends the FILTERS rather than a list of
 * thousands of keys — the server re-runs them, so what is cleared is what
 * matches at that moment.
 */
export function bulkDeleteUnsubscribes(
  payload: { keys: string[] } | ({ all: true } & Omit<UnsubscribeFilters, 'page'>),
): Promise<number> {
  return client
    .post<{ cleared: number }>('/admin/unsubscribes/bulk-delete', payload)
    .then((r) => r.data.cleared)
}
