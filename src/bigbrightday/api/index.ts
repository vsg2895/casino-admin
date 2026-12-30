/**
 * Big Bright Day — the events company's admin API.
 *
 * Everything goes through `client.ts`, like every other call in this panel:
 * it attaches the bearer token and handles `401 → logout`. Nothing here calls
 * axios directly.
 */
import client from '@/api/client'
import type {
  BbdAnnouncement,
  BbdEnquiry,
  BbdEnquiryCounts,
  BbdEvent,
  BbdEventPayload,
  BbdPreview,
  BbdSubscriber,
  BbdSubscriberCounts,
} from '@shared/types/bigbrightday'
import type { SimplePaginatedResponse } from '@shared/types/pagination'

const BASE = '/admin/bbd'

// ── Events ──────────────────────────────────────────────────────────────────

export function listEvents(params: Record<string, unknown> = {}) {
  return client
    .get<SimplePaginatedResponse<BbdEvent>>(`${BASE}/events`, { params })
    .then((r) => r.data)
}

/**
 * The count beside the listing. Every paginated list in this panel pairs the
 * two: `simplePaginate` returns no total, so the pager is sized from here and
 * any badge quoting a number shows THIS one, never the pager's estimate.
 */
export function countEvents(params: Record<string, unknown> = {}) {
  return client.get<{ total: number }>(`${BASE}/events/count`, { params }).then((r) => r.data)
}

export function getEvent(id: number) {
  return client.get<BbdEvent>(`${BASE}/events/${id}`).then((r) => r.data)
}

export function createEvent(payload: BbdEventPayload) {
  return client.post<BbdEvent>(`${BASE}/events`, payload).then((r) => r.data)
}

export function updateEvent(id: number, payload: BbdEventPayload) {
  return client.put<BbdEvent>(`${BASE}/events/${id}`, payload).then((r) => r.data)
}

export function deleteEvent(id: number) {
  return client.delete<{ deleted: boolean; message: string }>(`${BASE}/events/${id}`).then((r) => r.data)
}

// ── Announce ────────────────────────────────────────────────────────────────

export function getAnnouncement(id: number, kind: 'announcement' | 'reminder' = 'announcement') {
  return client
    .get<BbdAnnouncement>(`${BASE}/events/${id}/announcement`, { params: { kind } })
    .then((r) => r.data)
}

export function previewAnnouncement(id: number, kind: 'announcement' | 'reminder' = 'announcement') {
  return client.post<BbdPreview>(`${BASE}/events/${id}/preview`, { kind }).then((r) => r.data)
}

export function testAnnouncement(id: number, email: string, kind: 'announcement' | 'reminder' = 'announcement') {
  return client
    .post<{ ok: boolean; message: string }>(`${BASE}/events/${id}/test`, { email, kind })
    .then((r) => r.data)
}

/**
 * THE BLAST. `confirm` is required by the API in the body, not inferred from
 * the request existing — a send that cannot be recalled should not be
 * reachable by a double submit or a replayed request.
 */
export function announceEvent(id: number, kind: 'announcement' | 'reminder' = 'announcement') {
  return client
    .post<{ ok: boolean; queued: number; message: string }>(`${BASE}/events/${id}/announce`, {
      confirm: true,
      kind,
    })
    .then((r) => r.data)
}

// ── Subscribers ─────────────────────────────────────────────────────────────

export function listSubscribers(params: Record<string, unknown> = {}) {
  return client
    .get<SimplePaginatedResponse<BbdSubscriber>>(`${BASE}/subscribers`, { params })
    .then((r) => r.data)
}

export function countSubscribers(params: Record<string, unknown> = {}) {
  return client
    .get<BbdSubscriberCounts>(`${BASE}/subscribers/count`, { params })
    .then((r) => r.data)
}

/**
 * The CSV. A real navigation rather than an XHR, because the response is a
 * streamed download and the browser's own download handling is what should
 * receive it — and because `client.ts` would otherwise buffer a file of any
 * size into memory to hand back a blob nobody wants.
 *
 * It carries the SAME filters the screen is showing, so the export is what
 * the operator is looking at rather than the whole table.
 */
export function exportSubscribersUrl(params: Record<string, string> = {}): string {
  const qs = new URLSearchParams(params).toString()

  return `${client.defaults.baseURL ?? ''}${BASE}/subscribers/export${qs ? `?${qs}` : ''}`
}

export function deleteSubscriber(id: number) {
  return client
    .delete<{ deleted: boolean; message: string }>(`${BASE}/subscribers/${id}`)
    .then((r) => r.data)
}

// ── Enquiries ───────────────────────────────────────────────────────────────

export function listEnquiries(params: Record<string, unknown> = {}) {
  return client
    .get<SimplePaginatedResponse<BbdEnquiry>>(`${BASE}/enquiries`, { params })
    .then((r) => r.data)
}

export function countEnquiries(params: Record<string, unknown> = {}) {
  return client.get<BbdEnquiryCounts>(`${BASE}/enquiries/count`, { params }).then((r) => r.data)
}

export function setEnquiryHandled(id: number, handled: boolean) {
  return client
    .post<BbdEnquiry>(`${BASE}/enquiries/${id}/handled`, { handled })
    .then((r) => r.data)
}

export function deleteEnquiry(id: number) {
  return client.delete<{ deleted: boolean }>(`${BASE}/enquiries/${id}`).then((r) => r.data)
}
