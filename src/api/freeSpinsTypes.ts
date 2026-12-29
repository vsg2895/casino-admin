import client from './client'
import type { ApiResponse } from '@shared/types/api'
import type { FreeSpinsType, UpsertFreeSpinsTypePayload } from '@shared/types/freeSpinsType'

// Free spins types are GLOBAL master data, like bonus categories — a type is a
// property of the offer, not of the domain showing it.
//
// Nothing public reads them: they are the vocabulary a free-spin offer and a
// promotion template both speak, so there is no site scoping and no cache to
// flush.

export function listFreeSpinsTypes(): Promise<FreeSpinsType[]> {
  return client.get<ApiResponse<FreeSpinsType[]>>('/admin/free-spins-types').then((r) => r.data.data)
}

export function createFreeSpinsType(payload: UpsertFreeSpinsTypePayload): Promise<FreeSpinsType> {
  return client
    .post<ApiResponse<FreeSpinsType>>('/admin/free-spins-types', payload)
    .then((r) => r.data.data)
}

export function updateFreeSpinsType(
  id: number,
  payload: UpsertFreeSpinsTypePayload,
): Promise<FreeSpinsType> {
  return client
    .put<ApiResponse<FreeSpinsType>>(`/admin/free-spins-types/${id}`, payload)
    .then((r) => r.data.data)
}

/**
 * Delete a type.
 *
 * REJECTS WITH 409 when anything still points at it — the response body then
 * carries the explanation and the per-kind breakdown. That is not an error in
 * the request, so the caller shows `message` as a notice rather than attaching
 * it to a form field.
 */
export function deleteFreeSpinsType(id: number): Promise<{ deleted: boolean; message: string }> {
  return client
    .delete<{ deleted: boolean; message: string }>(`/admin/free-spins-types/${id}`)
    .then((r) => r.data)
}
