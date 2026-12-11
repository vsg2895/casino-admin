import client from './client'
import type { ApiResponse } from '@shared/types/api'
import type { SimplePaginatedResponse } from '@shared/types/pagination'
import type {
  BonusTemplate,
  BonusTemplateBonusOption,
  BonusTemplateRecipientType,
  BonusTemplateSend,
  BonusTemplateSendStatus,
  BonusTemplateSenderDefaults,
  PreviewBonusTemplatePayload,
  SendTestBonusTemplatePayload,
  UpsertBonusTemplatePayload,
} from '@shared/types/bonusTemplate'

// Bonus Template Builder — campaigns, their live preview, and the send log.
//
// No site id in any path: the branding site and the recipient scope are both
// FIELDS on the campaign, not route context. See the note at the top of
// @shared/types/bonusTemplate for why those are two different things.

export interface BonusTemplateFilters {
  page?: number
  per_page?: number
  /** Substring match on the campaign name. */
  search?: string
  /** The BRANDING site, which is the only site a campaign has a single value for. */
  site_id?: number
  status?: 'active' | 'paused'
}

export function listBonusTemplates(
  params?: BonusTemplateFilters,
): Promise<SimplePaginatedResponse<BonusTemplate>> {
  return client
    .get<SimplePaginatedResponse<BonusTemplate>>('/admin/bonus-templates', { params })
    .then((r) => r.data)
}

/** The totals the header shows — never derived from the page in hand. */
export function countBonusTemplates(
  params?: Omit<BonusTemplateFilters, 'page' | 'per_page'>,
): Promise<{ total: number; active: number }> {
  return client
    .get<{ total: number; active: number }>('/admin/bonus-templates/count', { params })
    .then((r) => r.data)
}

export function getBonusTemplate(id: number): Promise<BonusTemplate> {
  return client
    .get<ApiResponse<BonusTemplate>>(`/admin/bonus-templates/${id}`)
    .then((r) => r.data.data)
}

/** Creates the campaign PAUSED, always. Activation is a separate, checked step. */
export function createBonusTemplate(
  payload: UpsertBonusTemplatePayload,
): Promise<BonusTemplate> {
  return client
    .post<ApiResponse<BonusTemplate>>('/admin/bonus-templates', payload)
    .then((r) => r.data.data)
}

/**
 * Save edits.
 *
 * Saving does NOT re-read the bonus. The snapshot is retaken only when
 * `bonus_id` changes value, so an offer edited elsewhere cannot rewrite copy
 * that has already been sent. `refreshBonusTemplateBonus` is the deliberate
 * way to take the new values.
 */
export function updateBonusTemplate(
  id: number,
  payload: UpsertBonusTemplatePayload,
): Promise<BonusTemplate> {
  return client
    .put<ApiResponse<BonusTemplate>>(`/admin/bonus-templates/${id}`, payload)
    .then((r) => r.data.data)
}

/** Soft delete — the send history survives it. */
export function deleteBonusTemplate(id: number): Promise<void> {
  return client.delete(`/admin/bonus-templates/${id}`).then(() => undefined)
}

/** A paused copy with the same frozen bonus and no send history. */
export function duplicateBonusTemplate(id: number): Promise<BonusTemplate> {
  return client
    .post<ApiResponse<BonusTemplate>>(`/admin/bonus-templates/${id}/duplicate`)
    .then((r) => r.data.data)
}

/**
 * Switch it on, and stamp the backfill line.
 *
 * 422s with a `blockers` array when the campaign is not sendable yet — each
 * entry is a sentence the screen shows as-is.
 */
export function activateBonusTemplate(id: number): Promise<BonusTemplate> {
  return client
    .post<ApiResponse<BonusTemplate>>(`/admin/bonus-templates/${id}/activate`)
    .then((r) => r.data.data)
}

/** Stops the sweep AND the mail already queued — the job re-checks this flag. */
export function pauseBonusTemplate(id: number): Promise<BonusTemplate> {
  return client
    .post<ApiResponse<BonusTemplate>>(`/admin/bonus-templates/${id}/pause`)
    .then((r) => r.data.data)
}

/**
 * Take the live offer's values onto the frozen snapshot.
 *
 * Changes what everybody NOT YET SENT will receive, and nothing about what has
 * already gone out.
 */
export function refreshBonusTemplateBonus(id: number): Promise<BonusTemplate> {
  return client
    .post<ApiResponse<BonusTemplate>>(`/admin/bonus-templates/${id}/refresh-bonus`)
    .then((r) => r.data.data)
}

/**
 * Render the editor's current state.
 *
 * Two endpoints on purpose. With an `id`, the SAVED snapshot is used, because
 * that is what the campaign will actually send. Without one, there is no frozen
 * copy yet and the snapshot is read fresh from the chosen bonus — exactly what
 * creating the campaign is about to do.
 */
export function previewBonusTemplate(
  payload: PreviewBonusTemplatePayload,
  id?: number | null,
): Promise<{ html: string }> {
  const path =
    id == null ? '/admin/bonus-templates/preview' : `/admin/bonus-templates/${id}/preview`

  return client.post<{ html: string }>(path, payload).then((r) => r.data)
}

/** 200 sent · 502 the provider refused it · 422 nothing was sent. */
export interface BonusTemplateTestResult {
  ok: boolean
  message: string
}

/**
 * Send one test of the SAVED campaign through the transport the real send uses,
 * so a success here proves that path.
 *
 * Writes NOTHING to the send log, deliberately: a log row is the claim on an
 * address, and a test to the operator's own mailbox would otherwise block the
 * real send to them forever.
 */
export function sendTestBonusTemplate(
  id: number,
  to: string,
  name?: string,
): Promise<BonusTemplateTestResult> {
  return client
    .post<BonusTemplateTestResult>(`/admin/bonus-templates/${id}/test`, { to, name })
    .then((r) => r.data)
}

/**
 * Send one test of a campaign that has NOT been saved — the create screen.
 *
 * A separate function rather than an optional id on the one above, because
 * unlike `previewBonusTemplate` the two calls do not share a payload: the saved
 * endpoint reads the stored row and needs only an address, while this one
 * carries the whole draft. Same transport, same silence in the send log.
 */
export function sendTestBonusTemplateDraft(
  payload: SendTestBonusTemplatePayload,
): Promise<BonusTemplateTestResult> {
  return client
    .post<BonusTemplateTestResult>('/admin/bonus-templates/test', payload)
    .then((r) => r.data)
}

/**
 * The offers the builder may choose — everything EXCEPT special offers.
 *
 * `siteId` is the campaign's branding site. It does not filter the list: it
 * decides each row's `affiliate_url`, which is the CASINO's link for that
 * brand, so the field table under the picker shows the link the campaign
 * would actually send.
 */
export function listBonusTemplateBonuses(
  search?: string,
  siteId?: number | null,
): Promise<BonusTemplateBonusOption[]> {
  const params: Record<string, string | number> = {}
  if (search) params.search = search
  if (siteId != null) params.site_id = siteId

  return client
    .get<ApiResponse<BonusTemplateBonusOption[]>>('/admin/bonus-templates/bonus-options', {
      params: Object.keys(params).length > 0 ? params : undefined,
    })
    .then((r) => r.data.data)
}

/**
 * Sender fields to pre-fill a new campaign with, read from a site's Promotion
 * Emails row. A starting point the operator overwrites — the campaign keeps its
 * own copy and is never slaved to that row.
 */
export function getBonusTemplateSenderDefaults(
  siteId: number,
): Promise<BonusTemplateSenderDefaults> {
  return client
    .get<ApiResponse<BonusTemplateSenderDefaults>>(
      `/admin/bonus-templates/sender-defaults/${siteId}`,
    )
    .then((r) => r.data.data)
}

// ── Send history ────────────────────────────────────────────────────────────
//
// One endpoint serves both the global log and a single campaign's page, which
// just passes `bonus_template_id`.

export interface BonusTemplateSendFilters {
  page?: number
  per_page?: number
  /** PREFIX match on the address, like the newsletter and warmup searches. */
  search?: string
  bonus_template_id?: number
  /** The site the recipient SIGNED UP to — the useful one for a network campaign. */
  source_site_id?: number
  status?: BonusTemplateSendStatus
  recipient_type?: BonusTemplateRecipientType
  /**
   * Inclusive `YYYY-MM-DD` bounds on when the attempt was made (`created_at`,
   * not `sent_at` — a queued or failed row has no `sent_at`, and a filter that
   * dropped exactly the rows being looked for would be worse than none).
   */
  sent_from?: string
  sent_to?: string
  /**
   * The operator's IANA zone, so the server can place the day boundaries above
   * against the UTC column. Set from the browser; never a user-facing control.
   */
  tz?: string
}

export function listBonusTemplateSends(
  params?: BonusTemplateSendFilters,
): Promise<SimplePaginatedResponse<BonusTemplateSend>> {
  return client
    .get<SimplePaginatedResponse<BonusTemplateSend>>('/admin/bonus-templates/history', { params })
    .then((r) => r.data)
}

export function countBonusTemplateSends(
  params?: Omit<BonusTemplateSendFilters, 'page' | 'per_page'>,
): Promise<{ total: number; sent: number; failed: number; queued: number }> {
  return client
    .get<{ total: number; sent: number; failed: number; queued: number }>(
      '/admin/bonus-templates/history/count',
      { params },
    )
    .then((r) => r.data)
}

/**
 * Remove ONE row of the log.
 *
 * The row is the claim on that address, so deleting it makes the address
 * eligible again — an active campaign will mail it a second time. Occasionally
 * what you want for a failure whose cause is fixed; the screen says so first.
 */
export function deleteBonusTemplateSend(id: number): Promise<void> {
  return client.delete(`/admin/bonus-templates/history/${id}`).then(() => undefined)
}
