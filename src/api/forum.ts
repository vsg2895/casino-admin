import client from './client'
import { downloadFile } from './download'
import type {
  ForumAdminSection,
  ForumArticle,
  ForumCasinoOption,
  ForumCategory,
  ForumModerationAction,
  ForumModerationCounts,
  ForumMemberRole,
  ForumMemberRow,
  ForumModerationPost,
  ForumMemberPost,
  ForumPost,
  ForumPostStatus,
  ForumMemberStatus,
  UpsertForumArticlePayload,
  UpsertForumCategoryPayload,
  UpsertForumSectionPayload,
} from '@shared/types/community-forum'

/**
 * Community-forum admin API.
 *
 * Two shapes, matching the routes: the taxonomy and the discussions are nested
 * under a site, the moderation queue is global — a moderator works the whole
 * network's backlog in one list rather than switching sites to find it.
 */

/**
 * One page WITHOUT a total: these listings are simple-paginated. Each screen
 * sizes its paginator from the listing's `/count` endpoint instead.
 */
interface Paginated<T> {
  data: T[]
  meta: { current_page: number; per_page: number; has_more: boolean }
}

// ── taxonomy ─────────────────────────────────────────────────────────────────

export function listSections(siteId: number): Promise<ForumAdminSection[]> {
  return client.get<{ data: ForumAdminSection[] }>(`/admin/sites/${siteId}/forum-sections`).then((r) => r.data.data)
}

export function createSection(siteId: number, payload: UpsertForumSectionPayload): Promise<ForumAdminSection> {
  return client.post<{ data: ForumAdminSection }>(`/admin/sites/${siteId}/forum-sections`, payload).then((r) => r.data.data)
}

export function updateSection(siteId: number, id: number, payload: UpsertForumSectionPayload): Promise<ForumAdminSection> {
  return client.put<{ data: ForumAdminSection }>(`/admin/sites/${siteId}/forum-sections/${id}`, payload).then((r) => r.data.data)
}

export function deleteSection(siteId: number, id: number): Promise<void> {
  return client.delete(`/admin/sites/${siteId}/forum-sections/${id}`).then(() => undefined)
}

export function createCategory(siteId: number, payload: UpsertForumCategoryPayload): Promise<ForumCategory> {
  return client.post<{ data: ForumCategory }>(`/admin/sites/${siteId}/forum-categories`, payload).then((r) => r.data.data)
}

export function updateCategory(siteId: number, id: number, payload: UpsertForumCategoryPayload): Promise<ForumCategory> {
  return client.put<{ data: ForumCategory }>(`/admin/sites/${siteId}/forum-categories/${id}`, payload).then((r) => r.data.data)
}

export function deleteCategory(siteId: number, id: number): Promise<void> {
  return client.delete(`/admin/sites/${siteId}/forum-categories/${id}`).then(() => undefined)
}

// ── articles ─────────────────────────────────────────────────────────────────

export interface ForumArticleFilters {
  page?: number
  per_page?: number
  category_id?: number | null
  /** A casino id, or 'none' for topics about no casino. */
  casino_id?: number | 'none' | null
  status?: string | null
  pinned?: boolean | null
  /** A LOCAL calendar day — see utils/dayFilters. */
  from?: string | null
  to?: string | null
  /**
   * The operator's IANA timezone, so the server can place the day boundaries
   * of `from`/`to` correctly against the UTC `created_at` column. Set
   * automatically; never a user-facing control.
   */
  tz?: string | null
  search?: string | null
}

export function listArticles(siteId: number, params?: ForumArticleFilters): Promise<Paginated<ForumArticle>> {
  return client.get<Paginated<ForumArticle>>(`/admin/sites/${siteId}/forum-articles`, { params }).then((r) => r.data)
}

/** Discussions matching the filters — a dedicated COUNT, issued beside listArticles(). */
export function countArticles(siteId: number, params?: Omit<ForumArticleFilters, 'page' | 'per_page'>): Promise<number> {
  return client.get<{ total: number }>(`/admin/sites/${siteId}/forum-articles/count`, { params }).then((r) => r.data.total)
}

/** The casinos a topic of this site may be about: id and name only. */
export function listArticleCasinos(siteId: number): Promise<ForumCasinoOption[]> {
  return client.get<{ data: ForumCasinoOption[] }>(`/admin/sites/${siteId}/forum-articles/casinos`).then((r) => r.data.data)
}

export function getArticle(siteId: number, id: number): Promise<ForumArticle> {
  return client.get<{ data: ForumArticle }>(`/admin/sites/${siteId}/forum-articles/${id}`).then((r) => r.data.data)
}

export function createArticle(siteId: number, payload: UpsertForumArticlePayload): Promise<ForumArticle> {
  return client.post<{ data: ForumArticle }>(`/admin/sites/${siteId}/forum-articles`, payload).then((r) => r.data.data)
}

export function updateArticle(siteId: number, id: number, payload: UpsertForumArticlePayload): Promise<ForumArticle> {
  return client.put<{ data: ForumArticle }>(`/admin/sites/${siteId}/forum-articles/${id}`, payload).then((r) => r.data.data)
}

/** Deletes the discussion AND soft-deletes every post under it. */
export function deleteArticle(siteId: number, id: number): Promise<{ posts_removed: number; message: string }> {
  return client
    .delete<{ posts_removed: number; message: string }>(`/admin/sites/${siteId}/forum-articles/${id}`)
    .then((r) => r.data)
}

// ── editorial replies ────────────────────────────────────────────────────────
//
// A reply written by the team, stored against the signed-in admin's real user
// row and published under the site's team name. Members post through the public
// site as they always have; this is only the staff path.

export function createArticlePost(
  siteId: number,
  articleId: number,
  body: string,
  parentId?: number | null,
): Promise<ForumPost> {
  return client
    .post<{ data: ForumPost }>(`/admin/sites/${siteId}/forum-articles/${articleId}/posts`, {
      body,
      parent_id: parentId ?? null,
    })
    .then((r) => r.data.data)
}

/** Only the team's own replies are editable — a member's words stay theirs. */
export function updateArticlePost(
  siteId: number,
  articleId: number,
  postId: number,
  body: string,
): Promise<ForumPost> {
  return client
    .put<{ data: ForumPost }>(`/admin/sites/${siteId}/forum-articles/${articleId}/posts/${postId}`, { body })
    .then((r) => r.data.data)
}

// ── moderation ───────────────────────────────────────────────────────────────

export interface ForumModerationFilters {
  page?: number
  per_page?: number
  site_id?: number | null
  status?: ForumPostStatus | null
  reported?: boolean | null
  search?: string | null
}

export function listModerationPosts(params?: ForumModerationFilters): Promise<Paginated<ForumModerationPost>> {
  return client.get<Paginated<ForumModerationPost>>('/admin/forum-posts', { params }).then((r) => r.data)
}

/** Queue entries matching the filters — a dedicated COUNT, issued beside listModerationPosts(). */
export function countModerationPosts(params?: Omit<ForumModerationFilters, 'page' | 'per_page'>): Promise<number> {
  return client.get<{ total: number }>('/admin/forum-posts/count', { params }).then((r) => r.data.total)
}

export function moderationCounts(siteId?: number | null): Promise<ForumModerationCounts> {
  return client
    .get<{ data: ForumModerationCounts }>('/admin/forum-posts/counts', { params: { site_id: siteId ?? undefined } })
    .then((r) => r.data.data)
}

/** Bulk and single share one endpoint — they are the same operation. */
export function moderate(
  ids: number[],
  action: ForumModerationAction,
  reason?: string,
): Promise<{ affected: number; action: ForumModerationAction }> {
  return client
    .post<{ data: { affected: number; action: ForumModerationAction } }>('/admin/forum-posts/act', { ids, action, reason })
    .then((r) => r.data.data)
}

/**
 * Member-authored posts, every status.
 *
 * A DIFFERENT endpoint from listModerationPosts: that one is the triage queue
 * and defaults to pending, this one is the browse view and defaults to every
 * status. Same `moderate()` acts on both — publishing a post is one operation
 * wherever it is triggered from.
 */
export interface ForumMemberPostFilters {
  page?: number
  per_page?: number
  site_id?: number | null
  status?: ForumPostStatus | null
  member_id?: number | null
  search?: string | null
}

export interface ForumMemberPostPage {
  data: ForumMemberPost[]
  meta: {
    current_page: number
    per_page: number
    /** No total: the screen sizes its paginator from countForumMemberPosts(). */
    has_more: boolean
    /** Totals per status for the tabs — scoped by site, never by status. */
    by_status: Record<string, number>
  }
}

export function listForumMemberPosts(params?: ForumMemberPostFilters): Promise<ForumMemberPostPage> {
  return client
    .get<ForumMemberPostPage>('/admin/forum-member-posts', { params })
    .then((r) => r.data)
}

/** Member posts matching the filters — a dedicated COUNT, issued beside listForumMemberPosts(). */
export function countForumMemberPosts(params?: Omit<ForumMemberPostFilters, 'page' | 'per_page'>): Promise<number> {
  return client.get<{ total: number }>('/admin/forum-member-posts/count', { params }).then((r) => r.data.total)
}

export function setMemberStatus(
  memberId: number,
  status: ForumMemberStatus,
  opts?: { until?: string | null; reason?: string | null },
): Promise<{ id: number; status: ForumMemberStatus; banned_until: string | null }> {
  return client
    .patch<{ data: { id: number; status: ForumMemberStatus; banned_until: string | null } }>(
      `/admin/forum-members/${memberId}`,
      { status, until: opts?.until ?? null, reason: opts?.reason ?? null },
    )
    .then((r) => r.data.data)
}

export function listMemberPosts(memberId: number, page = 1): Promise<Paginated<ForumModerationPost>> {
  return client
    .get<Paginated<ForumModerationPost>>(`/admin/forum-members/${memberId}/posts`, { params: { page } })
    .then((r) => r.data)
}

// ── members ──────────────────────────────────────────────────────────────────

export interface ForumMemberFilters {
  page?: number
  per_page?: number
  site_id?: number | null
  status?: ForumMemberStatus | null
  role?: ForumMemberRole | null
  verified?: boolean | null
  search?: string | null
}

/**
 * A page of members WITHOUT a total: the listing is simple-paginated, and the
 * screen sizes its paginator from countMembers() instead.
 */
export interface ForumMemberPage {
  data: ForumMemberRow[]
  meta: { current_page: number; per_page: number; has_more: boolean }
}

export function listMembers(params?: ForumMemberFilters): Promise<ForumMemberPage> {
  return client.get<ForumMemberPage>('/admin/forum-members', { params }).then((r) => r.data)
}

/** Members matching the filters — a dedicated COUNT, issued beside listMembers(). */
export function countMembers(params?: Omit<ForumMemberFilters, 'page' | 'per_page'>): Promise<number> {
  return client.get<{ total: number }>('/admin/forum-members/count', { params }).then((r) => r.data.total)
}

/** The two shapes the Users export comes in. */
export type ForumMemberExportFormat = 'csv' | 'xlsx'

/**
 * The members matching these filters, as a file the browser saves.
 *
 * Takes the SAME filters as the listing, search included, so the file is what
 * the screen is showing rather than "everyone" — and it is built from the same
 * query server-side, so the two cannot disagree about who matches. Both
 * formats come from one endpoint and carry the same columns; only the writer
 * differs.
 *
 * Goes through downloadFile(): the endpoint is behind the Sanctum bearer
 * token, which a plain <a href> would not send.
 */
export function exportMembers(
  params?: Omit<ForumMemberFilters, 'page' | 'per_page'>,
  format: ForumMemberExportFormat = 'csv',
): Promise<void> {
  const query = new URLSearchParams()

  for (const [key, value] of Object.entries(params ?? {})) {
    // null and '' mean "no filter" on this screen; a boolean has to travel as
    // 0/1 so PHP's validator reads it as one.
    if (value === null || value === undefined || value === '') continue
    query.set(key, typeof value === 'boolean' ? (value ? '1' : '0') : String(value))
  }

  // Always sent, so the request says which file it wants rather than relying
  // on the server's default staying what it is today.
  query.set('format', format)

  return downloadFile(`/admin/forum-members/export?${query.toString()}`, `forum-users.${format}`)
}

/**
 * Change a member's role.
 *
 * Its own endpoint, not folded into setMemberStatus: role and status are
 * different axes, and one call that set both would make "ban this moderator"
 * silently demote them.
 */
export function setMemberRole(memberId: number, role: ForumMemberRole): Promise<{ id: number; role: ForumMemberRole }> {
  return client
    .patch<{ data: { id: number; role: ForumMemberRole } }>(`/admin/forum-members/${memberId}/role`, { role })
    .then((r) => r.data.data)
}
