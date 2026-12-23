import type { Byline } from './author'

// Fields match ArticleResource.php — one editorial guide.
//
// The ONLY content type in this application that is not shared between the six
// domains. Casinos, categories and offers are global master data, which is why
// so much effort goes into keeping their pages distinct; an article's text
// belongs to one site, so nothing here needs de-duplicating.

export interface Article {
  id: number
  site_id: number
  /** Which section this belongs to: evergreen guide, or dated news post. */
  type: 'guide' | 'news'
  /**
   * The publication this item's FACTS came from, when it was ingested from a
   * feed rather than written in the admin. Null for everything hand-written.
   *
   * The copy itself is always original — only the facts are borrowed — so this
   * is a credit and a provenance trail, not an authorship claim.
   */
  source_name: string | null
  /** The original article, for the outbound credit link. */
  source_url: string | null
  title: string
  slug: string
  excerpt: string | null
  /** Minutes to read at 200 wpm, computed from the body. Null when empty. */
  read_minutes: number | null
  /**
   * Absent from LISTING responses — twenty cards do not need twenty full
   * articles, and shipping them would make the guides index the heaviest
   * response on the site.
   */
  body?: string | null
  /**
   * Detail responses only, like `body`. An editor's own plain-text comment,
   * shown on the news page as "Editor's note". Never generated; its words
   * count toward the indexing bar.
   */
  editor_note?: string | null
  hero_image_path: string | null
  /**
   * Detail responses only. The cover's pixel size, when it is a raster file
   * stored on the API; null for an SVG, a remote URL or a missing file. The
   * news page uses it to pick a share image that is at least 1200px wide.
   */
  hero_image_size?: { width: number; height: number } | null
  /**
   * ISO-8601. The only publication control: null is a draft, a past date is
   * live, a future date is scheduled. The public API never returns a draft or a
   * future-dated article at all.
   */
  published_at: string | null
  /** Shown on the site. Separate from published_at, which is the date. */
  active: boolean
  /** Promoted to the home page's Best News strip. */
  featured: boolean
  /**
   * Picked for the news page's "Most Popular" rail.
   *
   * Separate from `featured`, which drives the home page strip. The two were
   * one flag and could not be curated apart: promoting a post to the home page
   * silently put it in the rail as well.
   */
  to_be_most_popular: boolean
  /**
   * Pinned by an editor: NOTHING deletes this post.
   *
   * News is the only content type the application deletes by itself — the
   * rolling window on `news:scrape` and `news:delete-old` — and that deletion
   * is permanent: the row goes, its cover goes, and the URL answers 410 Gone.
   * While this is true the post is out of both sweeps, the admin's Delete
   * button refuses it with a 422, and the model vetoes any other path.
   *
   * Meaningful on news only; nothing deletes a guide on a schedule. The public
   * pages ignore it.
   */
  keep_forever: boolean
  meta_title: string | null
  meta_description: string | null
  canonical_url: string | null
  noindex: boolean
  /**
   * ADMIN LISTING ONLY. True while a scraped draft has not been through
   * `news:rewrite`: its title and excerpt are still the source's wording, so
   * it must not be published as it stands. Absent from every other response.
   */
  awaiting_rewrite?: boolean
  /**
   * Admin listing only: where a scraped news post stands with `news:rewrite`.
   * Absent from every other response.
   */
  rewrite?: ArticleRewriteStatus
  author_id?: number | null
  reviewed_by_id?: number | null
  last_reviewed_at?: string | null
  /** Detail endpoints only; null when nobody visible is named. */
  byline?: Byline | null
  updated_at: string | null
  /**
   * Detail responses only. When the TEXT last changed (title, excerpt, body or
   * cover), never later than an admin toggle could make it — and never before
   * `published_at`. Use it for `dateModified`; `updated_at` moves on any save.
   */
  content_modified_at?: string | null
}

export interface UpsertArticlePayload {
  title: string
  /** Generated from the title when omitted. Ignored on a published article. */
  slug?: string | null
  excerpt?: string | null
  body?: string | null
  /** Plain text, at most 2000 characters. */
  editor_note?: string | null
  hero_image_path?: string | null
  published_at?: string | null
  active?: boolean
  featured?: boolean
  to_be_most_popular?: boolean
  /** Pin the post against every automatic deletion. See `Article.keep_forever`. */
  keep_forever?: boolean
  meta_title?: string | null
  meta_description?: string | null
  canonical_url?: string | null
  noindex?: boolean
  /** Authors of the article's own site only. */
  author_id?: number | null
  reviewed_by_id?: number | null
  last_reviewed_at?: string | null
}

/**
 * - `rewritten`      — original copy has been written
 * - `not_attempted`  — no copy yet, and news:rewrite has not tried this post
 * - `attempt_failed` — no copy yet although news:rewrite tried; see last_error
 * - `written_here`   — written in the admin, not scraped: nothing to rewrite
 */
export type ArticleRewriteState = 'rewritten' | 'not_attempted' | 'attempt_failed' | 'written_here'

/**
 * The admin listing's `rewrite` filter. `not_rewritten` = not_attempted + attempt_failed.
 *
 * `keep_forever` is the odd one out: it is not a rewrite state but shares the
 * dropdown, because the dropdown is the listing's only filter. The server
 * answers it outside the ingested-only narrowing the others get, so a post
 * written by hand in the admin still appears when it is pinned.
 */
export type ArticleRewriteFilter =
  | 'rewritten'
  | 'not_rewritten'
  | 'not_attempted'
  | 'attempt_failed'
  | 'keep_forever'

export interface ArticleRewriteStatus {
  state: ArticleRewriteState
  /** Every non-dry-run attempt, whatever its outcome. */
  attempts: number
  last_attempt_at: string | null
  /** Outcome of the last attempt. */
  last_result: 'rewritten' | 'rejected' | 'failed' | null
  /** Why the last attempt produced no copy; null once one succeeds. */
  last_error: string | null
}
