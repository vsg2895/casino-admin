import client from './client'
import type { ApiResponse } from '@shared/types/api'
import type { ReceiverTag, UpsertReceiverTagPayload } from '@shared/types/receiverTag'

/**
 * Tags for the three global address lists — Custom Receivers (Mailgun and
 * SendGrid) and Warmup.
 *
 * NOT PAGINATED, unlike every other listing here. These feed pickers on three
 * separate screens (both import dialogs and the schedule form), and a paged
 * picker hides the option the operator is looking for. The API returns the
 * whole set; the name is capped at 64 characters, so it stays small.
 */

export function listReceiverTags(): Promise<ReceiverTag[]> {
  return client.get<{ data: ReceiverTag[] }>('/admin/receiver-tags').then((r) => r.data.data)
}

export function createReceiverTag(payload: UpsertReceiverTagPayload): Promise<ReceiverTag> {
  return client
    .post<ApiResponse<ReceiverTag>>('/admin/receiver-tags', payload)
    .then((r) => r.data.data)
}

export function updateReceiverTag(
  id: number,
  payload: UpsertReceiverTagPayload,
): Promise<ReceiverTag> {
  return client
    .put<ApiResponse<ReceiverTag>>(`/admin/receiver-tags/${id}`, payload)
    .then((r) => r.data.data)
}

/**
 * Delete a tag.
 *
 * Removes the LABEL and never the addresses — a tag is not a list. Any
 * schedule filtering by it falls back to mailing its whole list, which is why
 * the screen confirms before calling this.
 */
export function deleteReceiverTag(id: number): Promise<void> {
  return client.delete(`/admin/receiver-tags/${id}`).then(() => undefined)
}
