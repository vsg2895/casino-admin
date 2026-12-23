import client from './client'
import type { ApiResponse } from '@shared/types/api'
import type { Article, ArticleRewriteFilter, UpsertArticlePayload } from '@shared/types/article'

/** Which section an article belongs to. Mirrors Article::TYPES on the server. */
export type ArticleType = 'guide' | 'news'

const query = (type: ArticleType) => `?type=${encodeURIComponent(type)}`

// Guides and News are nested under a site — the only content types in this
// application that belong to exactly one domain.
//
// They share one table and one endpoint, separated by `?type=`. `guide` is the
// default on both sides, so nothing written before News existed had to change.
//
// The admin listing includes DRAFTS; the public one cannot. That asymmetry is
// the entire point of having a draft state.

/**
 * One PAGE of articles, plus the totals the screen needs.
 *
 * `published_count` comes from the server because the client now only ever
 * holds one page: the banner above the table reports how many entries are
 * live, and the guides section's three-article threshold reads the same
 * number. Counting the rows in hand would understate both as soon as there
 * is a second page.
 */
export interface ArticlePage {
  data: Article[]
  meta: {
    current_page: number
    per_page: number
    /**
     * Whether a next page exists. There is no `total`: the listing is
     * simple-paginated, and the screen sizes its paginator from countArticles().
     */
    has_more: boolean
    published_count: number
    /**
     * The two curated rails, counted VISIBLE-and-flagged rather than merely
     * flagged — a draft with the box ticked is on no rail, and counting it
     * would send an editor looking for a post the site is not showing.
     */
    most_popular_count: number
    /** The home page's news strip: `featured` on the server. */
    featured_count: number
  }
}

/**
 * `perPage` is passed through because the table offers a rows-per-page control.
 *
 * It used to be absent, and the screen could not hold a choice because of it:
 * picking 50 asked for nothing, the server answered with its own default of 15,
 * and the view then copied `meta.per_page` back into the control — so the
 * dropdown snapped to 15 every time. The server has always accepted and
 * validated the parameter (5–100); only the client never sent it.
 */
export function listArticles(
  siteId: number,
  type: ArticleType = 'guide',
  page = 1,
  perPage?: number,
  rewrite?: ArticleRewriteFilter | null,
): Promise<ArticlePage> {
  return client
    .get<ArticlePage>(
      `/admin/sites/${siteId}/articles${query(type)}&page=${page}`
      + (perPage ? `&per_page=${perPage}` : '')
      + rewriteQuery(rewrite),
    )
    .then((r) => r.data)
}

/**
 * Every entry in this site's section — a dedicated COUNT that sizes the
 * paginator, so it takes the same `rewrite` filter as the listing.
 */
export function countArticles(
  siteId: number,
  type: ArticleType = 'guide',
  rewrite?: ArticleRewriteFilter | null,
): Promise<number> {
  return client
    .get<{ total: number }>(`/admin/sites/${siteId}/articles/count${query(type)}${rewriteQuery(rewrite)}`)
    .then((r) => r.data.total)
}

/** News only: narrow to scraped posts in one rewrite state. Absent = every post. */
const rewriteQuery = (rewrite?: ArticleRewriteFilter | null) =>
  rewrite ? `&rewrite=${encodeURIComponent(rewrite)}` : ''

export function getArticle(siteId: number, id: number, type: ArticleType = 'guide'): Promise<Article> {
  return client
    .get<ApiResponse<Article>>(`/admin/sites/${siteId}/articles/${id}${query(type)}`)
    .then((r) => r.data.data)
}

export function createArticle(
  siteId: number,
  payload: UpsertArticlePayload,
  type: ArticleType = 'guide',
): Promise<Article> {
  return client
    .post<ApiResponse<Article>>(`/admin/sites/${siteId}/articles${query(type)}`, payload)
    .then((r) => r.data.data)
}

export function updateArticle(
  siteId: number,
  id: number,
  payload: UpsertArticlePayload,
  type: ArticleType = 'guide',
): Promise<Article> {
  return client
    .put<ApiResponse<Article>>(`/admin/sites/${siteId}/articles/${id}${query(type)}`, payload)
    .then((r) => r.data.data)
}

export function deleteArticle(siteId: number, id: number, type: ArticleType = 'guide'): Promise<void> {
  return client.delete(`/admin/sites/${siteId}/articles/${id}${query(type)}`).then(() => undefined)
}

/** What a bulk delete actually did. `deleted` is measured, never predicted. */
export type BulkDeleteResult = {
  /** Ids asked for, after duplicates were dropped. */
  requested: number
  deleted: number
  /** Skipped because they are pinned with "Keep forever". */
  kept_forever: number
  /** Asked for but not this site's, or not this type. */
  not_found: number
}

/**
 * Delete up to 200 posts in one request.
 *
 * POST, not DELETE, because it carries a body — and the server unwraps every
 * link to the removed posts and revalidates the site ONCE for the batch,
 * which a loop of single deletes could not do.
 */
export function bulkDeleteArticles(
  siteId: number,
  ids: number[],
  type: ArticleType = 'guide',
): Promise<BulkDeleteResult> {
  return client
    .post(`/admin/sites/${siteId}/articles/bulk-delete${query(type)}`, { ids })
    .then((r) => r.data as BulkDeleteResult)
}
