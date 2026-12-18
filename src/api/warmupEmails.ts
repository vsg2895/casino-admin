import client from './client'
import { downloadFile } from './download'
import type { ApiResponse } from '@shared/types/api'
import type { SimplePaginatedResponse } from '@shared/types/pagination'
import type {
  WarmupCustomPreview,
  WarmupEmail,
  WarmupHistoryEntry,
  WarmupImportSummary,
  WarmupLastSend,
  WarmupRecipientPreview,
  WarmupSendPayload,
  WarmupSendResult,
  WarmupSendStatus,
  WarmupTemplate,
} from '@shared/types/warmupEmail'

export interface WarmupFilters {
  page?: number
  per_page?: number
  search?: string
  /**
   * Show only addresses carrying ANY of these tags. Omit for every tag.
   *
   * Serialized by axios as `tag_ids[]=1&tag_ids[]=2`, so PHP reads an array.
   * Same query string as the Custom Receivers lists — the three global lists
   * carry the same tags and are filtered the same way.
   */
  tag_ids?: number[]
  /**
   * Include the addresses that carry NO tag at all — the "No tags" option in
   * the picker, which is a selection and not the absence of one. Alone it
   * shows only untagged addresses; beside `tag_ids` it is OR'd with them.
   */
  untagged?: boolean
  /**
   * Narrow by whether the address has ever been sent to.
   *
   * `never` is the one this screen exists for: a list is imported in bulk and
   * the question that matters is which addresses the rotation has not reached
   * yet. Omit for both.
   */
  sent_state?: 'never' | 'sent'
  /**
   * The `last_sent_at` window, as `YYYY-MM-DDTHH:mm` local wall-clock straight
   * from the datetime inputs — never converted here, and always paired with
   * `tz` so the server can place the boundary in the operator's own zone (see
   * App\Support\DayWindow, and the warning in utils/dayFilters).
   *
   * Ignored by the server when `sent_state` is `never`: a NULL last_sent_at
   * cannot satisfy a range, so applying both would always return nothing.
   */
  last_sent_from?: string
  last_sent_to?: string
  /** IANA zone the window above is read in. */
  tz?: string
}

export interface WarmupHistoryFilters {
  page?: number
  per_page?: number
  search?: string
  site_id?: number
  template?: string
  status?: WarmupSendStatus
  /** One run's rows only — `WarmupLastSend.id`. */
  send_id?: number
  /**
   * Inclusive `sent_at` bounds, as `YYYY-MM-DD`. Both ends cover the whole day
   * in UTC — the zone the column is stored in — so a row sent near midnight can
   * fall on the adjacent day from the one the table displays locally.
   */
  sent_from?: string
  sent_to?: string
  /**
   * The operator's IANA timezone, so the server can place the day boundaries
   * of the date filters above against the UTC column they compare. Set
   * automatically from the browser; never a user-facing control.
   * See utils/dayFilters.
   */
  tz?: string
}

export function listWarmupEmails(params?: WarmupFilters): Promise<SimplePaginatedResponse<WarmupEmail>> {
  return client
    .get<SimplePaginatedResponse<WarmupEmail>>('/admin/warmup-emails', { params })
    .then((r) => r.data)
}

// Total matching the current filters. A dedicated COUNT on the server, issued
// separately from the listing so the paginated query never carries its weight.
export function countWarmupEmails(
  params?: Omit<WarmupFilters, 'page' | 'per_page'>,
): Promise<number> {
  return client.get<{ total: number }>('/admin/warmup-emails/count', { params }).then((r) => r.data.total)
}

export function createWarmupEmail(email: string): Promise<ApiResponse<WarmupEmail>> {
  return client.post<ApiResponse<WarmupEmail>>('/admin/warmup-emails', { email }).then((r) => r.data)
}

export function updateWarmupEmail(id: number, email: string): Promise<ApiResponse<WarmupEmail>> {
  return client.put<ApiResponse<WarmupEmail>>(`/admin/warmup-emails/${id}`, { email }).then((r) => r.data)
}

export function deleteWarmupEmail(id: number): Promise<void> {
  return client.delete(`/admin/warmup-emails/${id}`).then(() => undefined)
}

export function bulkDeleteWarmupEmails(ids: number[]): Promise<{ deleted: number }> {
  return client.post<{ deleted: number }>('/admin/warmup-emails/bulk-delete', { ids }).then((r) => r.data)
}

/**
 * The list as an .xlsx, honouring the CURRENT FILTERS — search and tags alike.
 *
 * Takes the same object the listing and the count are given, because the
 * server builds all three from one query: the file is what the screen is
 * showing, across every page. Its first column is headed "Email", so the file
 * can be fed straight back to the import below.
 */
export function exportWarmupEmails(filters?: Omit<WarmupFilters, 'page' | 'per_page'>): Promise<void> {
  const query = new URLSearchParams()
  const term = filters?.search?.trim() ?? ''

  if (term !== '') query.set('search', term)
  // Repeated `tag_ids[]`, the shape PHP reads as an array — the same one axios
  // produces for the listing, so the two requests cannot be read differently.
  for (const id of filters?.tag_ids ?? []) query.append('tag_ids[]', String(id))
  if (filters?.untagged) query.set('untagged', '1')

  const qs = query.toString()

  return downloadFile(`/admin/warmup-emails/export${qs ? `?${qs}` : ''}`, 'warmup-emails.xlsx')
}

// Runs synchronously and returns the per-row breakdown, unlike the newsletter
// import — a warmup list is small enough that the admin gets an answer at once.
/** @param tagIds applied to every address in the file, new or already on the list */
export function importWarmupEmails(file: File, tagIds: number[] = []): Promise<WarmupImportSummary> {
  const form = new FormData()
  form.append('file', file)
  // tag_ids[] so PHP reads an array. Nothing is sent when none are chosen,
  // which is exactly how every import worked before tags existed.
  for (const id of tagIds) form.append('tag_ids[]', String(id))
  return client
    .post<WarmupImportSummary>('/admin/warmup-emails/import', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    .then((r) => r.data)
}

// Templates a warmup run may use — the catalog filtered by the warmup allow-list. Served
// from the same allow-list the server validates against, so the dropdown can
// never offer something the send would reject.
export function listWarmupTemplates(): Promise<{ data: WarmupTemplate[] }> {
  return client.get<{ data: WarmupTemplate[] }>('/admin/warmup-emails/templates').then((r) => r.data)
}

// The "Custom HTML" email as it will be sent: the HTML exactly as typed, the
// generated plain-text part, its size and the pre-send warnings. Read-only —
// nothing is stored or mailed. Same limits as the send, so what previews can go.
export function previewWarmupCustomEmail(payload: {
  custom_subject: string
  custom_html: string
}): Promise<WarmupCustomPreview> {
  return client
    .post<ApiResponse<WarmupCustomPreview>>('/admin/warmup-emails/custom-preview', payload)
    .then((r) => r.data.data)
}

// Queues a warmup run: one site's template, sent to `count` addresses — or to the
// whole list when `count` is omitted. Still goes over the .env SMTP mailer;
// resolves as soon as the fan-out is queued, not when delivery finishes.
// Returns 409 if a run is already in flight.
export function sendWarmupEmails(payload: WarmupSendPayload): Promise<WarmupSendResult> {
  return client
    .post<WarmupSendResult>('/admin/warmup-emails/send', payload)
    .then((r) => r.data)
}

// Who a run with these settings would reach right now. Runs the same query as the
// send, so the dialog's preview and the actual audience can never disagree. Also
// carries the cooldown bounds, so the number input takes its min/max from the
// server instead of hard-coding them here.
export function previewWarmupRecipients(params?: {
  count?: number | null
  cooldown_days?: number | null
}): Promise<WarmupRecipientPreview> {
  return client
    .get<ApiResponse<WarmupRecipientPreview>>('/admin/warmup-emails/recipients', { params })
    .then((r) => r.data.data)
}

/**
 * The ACTUAL addresses a run with these settings would take, in send order.
 *
 * `previewWarmupRecipients` above answers "how many"; this answers "which ones".
 * It walks the same selection the send walks, writes nothing, and the server
 * caps the rows it returns — `meta.truncated` says when the real audience is
 * larger than the list on screen.
 */
export interface WarmupBatchPreview {
  data: WarmupEmail[]
  meta: {
    total: number
    eligible_count: number
    would_reach: number
    preview_count: number
    preview_limit: number
    truncated: boolean
    cooldown_days: number | null
    count: number | null
  }
}

export function previewWarmupBatch(params?: {
  count?: number | null
  cooldown_days?: number | null
}): Promise<WarmupBatchPreview> {
  return client
    .get<WarmupBatchPreview>('/admin/warmup-emails/recipients/preview', { params })
    .then((r) => r.data)
}

// Stops the current run: queued batches will not send, and the run lock is freed
// so a new run can start immediately. Safe when nothing is running.
export interface WarmupCancelResult {
  ok: boolean
  warmup_send_id: number | null
  // Freeing the lock is what actually unblocks a new run; stopping queued
  // batches is reported separately because it can be unavailable on its own
  // (e.g. the cancelled_at migration has not run on this environment yet).
  lock_freed: boolean
  queued_work_stopped: boolean
  message: string
}

export function cancelWarmupRun(): Promise<WarmupCancelResult> {
  return client
    .post<WarmupCancelResult>('/admin/warmup-emails/cancel')
    .then((r) => r.data)
}

/**
 * The last warmup run, summarised — or null when none has happened.
 *
 * Read on opening the Warmup screen, which is where "how many went out last
 * time?" is actually asked. Two indexed queries on the server and nothing
 * written, so it is safe to call on every mount.
 */
export function getLastWarmupSend(): Promise<WarmupLastSend | null> {
  return client
    .get<ApiResponse<WarmupLastSend | null>>('/admin/warmup-emails/last-send')
    .then((r) => r.data.data)
}

// ── History ───────────────────────────────────────────────────────────────────
// Per-address delivery log: which address, from which site, with which template,
// and when. Read-only.
export function listWarmupHistory(
  params?: WarmupHistoryFilters,
): Promise<SimplePaginatedResponse<WarmupHistoryEntry>> {
  return client
    .get<SimplePaginatedResponse<WarmupHistoryEntry>>('/admin/warmup-emails/history', { params })
    .then((r) => r.data)
}

// Dedicated COUNT for the history, issued separately from the listing so the
// paginated query never carries its weight.
/** Remove ONE delivery-history row. The address stays on the warmup list. */
export function deleteWarmupHistory(id: number): Promise<void> {
  return client.delete(`/admin/warmup-emails/history/${id}`).then(() => undefined)
}

export function countWarmupHistory(
  params?: Omit<WarmupHistoryFilters, 'page' | 'per_page'>,
): Promise<number> {
  return client
    .get<{ total: number }>('/admin/warmup-emails/history/count', { params })
    .then((r) => r.data.total)
}
