// Fields match the Forum* resources and controllers in the Laravel API.
//
// The community forum is a DIFFERENT feature from `site_forums` / ForumSettings
// in ./forum-settings — that one configures the combined *reviews* feed, which
// used to live at /forum and now lives at /reviews. Only the word is shared.

import type { SignupIpSource } from './signupOrigin'
import type { DeviceProfile } from './deviceProfile'

export type ForumPostStatus = 'pending' | 'approved' | 'rejected' | 'spam'

export type ForumArticleStatus = 'draft' | 'published' | 'archived'

export type ForumMemberStatus = 'active' | 'muted' | 'banned'

/**
 * What the account IS. Everyone registers as 'user'.
 *
 * Separate from ForumMemberStatus, which is what moderation has DONE to it —
 * collapsing the two would mean a banned moderator loses their role on being
 * unbanned.
 */
export type ForumMemberRole = 'user' | 'moderator'

export type ForumReportReason = 'spam' | 'abuse' | 'off_topic' | 'other'

/** The last post in a board, denormalised onto the category row. */
export interface ForumLastPost {
  at: string | null
  article_id: number | null
  article_title: string | null
  article_slug: string | null
  author_name: string | null
  post_id: number | null
}

export interface ForumCategory {
  id: number
  name: string
  slug: string
  description: string | null
  icon: string | null
  articles_count: number
  posts_count: number
  /** Absent on a board nobody has posted in yet. */
  last_post?: ForumLastPost
}

export interface ForumSection {
  id: number
  name: string
  slug: string
  description: string | null
  categories: ForumCategory[]
}

export interface ForumArticle {
  id: number
  title: string
  slug: string
  excerpt: string | null
  /** Present only on the detail route and in the admin editor. */
  body?: string
  cover_image_path: string | null
  pinned: boolean
  locked: boolean
  posts_count: number
  views_count: number
  published_at: string | null
  last_post_at: string | null
  status?: ForumArticleStatus
  created_at?: string
  category?: { id: number; name: string; slug: string }
  author?: { name: string } | null
  /** Admin only: the casino this topic is about, null for a general topic. */
  casino_id?: number | null
  casino?: { id: number; name: string } | null
}

/** A casino a topic may be about: one attached to the topic's site. Admin only. */
export interface ForumCasinoOption {
  id: number
  name: string
}

export interface ForumPostAuthor {
  /** A member's chosen name, or the site's team name on an editorial reply. */
  display_name: string
  /**
   * Null on an editorial reply: the editorial team has no member profile to
   * link to, no avatar and no post tally that would mean anything.
   */
  slug: string | null
  avatar_path: string | null
  posts_count: number | null
  /**
   * Written by the editorial team rather than by a registered member.
   *
   * Sent explicitly so a reader can be shown which replies are staff, rather
   * than the frontend having to infer it from a missing slug.
   */
  is_team: boolean
}

export interface ForumPost {
  id: number
  parent_id: number | null
  depth: number
  /** Plain text — never HTML. See ForumContent on the server for why. */
  body: string
  created_at: string | null
  edited_at: string | null
  author?: ForumPostAuthor
  comments?: ForumPost[]
}

export interface ForumStats {
  posts: number
  articles: number
  members: number
  online: number
}

export interface ForumLatestPost {
  id: number
  excerpt: string
  created_at: string | null
  author: string | null
  article: { title: string; slug: string; category: string | null } | null
}

export interface ForumHotThread {
  id: number
  title: string
  slug: string
  category: string | null
  posts_count: number
  views_count: number
}

/** GET /forum — the index, all three tabs in one payload. */
export interface ForumIndexResponse {
  sections: ForumSection[]
  stats: ForumStats
  latest: ForumLatestPost[]
  hot: ForumHotThread[]
}

/** GET /forum/{category} */
export interface ForumCategoryResponse {
  category: ForumCategory
  articles: ForumArticle[]
}

/** GET /forum/{category}/{article} — posts are KEYSET paginated. */
export interface ForumArticleResponse {
  article: ForumArticle
  posts: ForumPost[]
}

export interface ForumKeysetMeta {
  /** Opaque. Pass back as `?after=` for the next page; null means the end. */
  next_cursor: string | null
  prev_cursor: string | null
  per_page: number
}

// ── members ──────────────────────────────────────────────────────────────────

export interface ForumMember {
  id: number
  display_name: string
  slug: string
  avatar_path: string | null
  posts_count: number
  verified: boolean
  /** Why a reply may be held — the form explains rather than just saying "pending". */
  pre_moderated: boolean
  may_post_links: boolean
  status: ForumMemberStatus
  role: ForumMemberRole
}

export interface ForumSession {
  token: string
  member: ForumMember
}

// ── admin ────────────────────────────────────────────────────────────────────

/** One row in the moderation queue. */
export interface ForumModerationPost {
  id: number
  body: string
  status: ForumPostStatus
  depth: number
  is_comment: boolean
  created_at: string | null
  deleted_at: string | null
  open_reports_count: number
  /** Moderators only — never in a public resource. */
  ip_address: string | null
  author: {
    id: number
    display_name: string
    slug: string
    email: string
    status: ForumMemberStatus
    posts_count: number
    approved_posts_count: number
    registered_at: string | null
  } | null
  article: { id: number; title: string; slug: string; category: string | null } | null
}

/**
 * One member-authored post on the admin's Member Posts screen.
 *
 * Close to ForumModerationPost but not the same shape, and deliberately its
 * own type: that one describes a TRIAGE row (it carries `ip_address` and
 * `depth` because a moderator judging spam needs them), this one describes a
 * BROWSE row, where when a post was edited and when it was published is what
 * the screen is actually for.
 */
export interface ForumMemberPost {
  id: number
  body: string
  status: ForumPostStatus
  is_comment: boolean
  created_at: string | null
  edited_at: string | null
  approved_at: string | null
  deleted_at: string | null
  open_reports_count: number
  site_id: number
  author: {
    id: number
    display_name: string
    email: string
    status: ForumMemberStatus
    posts_count: number
    approved_posts_count: number
    registered_at: string | null
  } | null
  article: {
    id: number
    title: string
    slug: string
    category: string | null
    board: string | null
  } | null
}

export type ForumModerationAction = 'approve' | 'reject' | 'spam' | 'delete' | 'restore'

export interface ForumModerationCounts {
  pending: number
  reported: number
  spam: number
}

export interface ForumAdminSection {
  id: number
  name: string
  slug: string
  description: string | null
  position: number
  active: boolean
  categories: ForumCategory[]
}

export interface UpsertForumSectionPayload {
  name: string
  description?: string | null
  position?: number
  active?: boolean
}

export interface UpsertForumCategoryPayload {
  forum_section_id: number
  name: string
  description?: string | null
  icon?: string | null
  position?: number
  active?: boolean
}

export interface UpsertForumArticlePayload {
  forum_category_id: number
  /** A casino attached to the site, or null for a general topic. */
  casino_id?: number | null
  title: string
  slug?: string | null
  excerpt?: string | null
  body: string
  cover_image_path?: string | null
  status: ForumArticleStatus
  pinned?: boolean
  locked?: boolean
  published_at?: string | null
}

/** One row in the admin's forum Users screen. */
export interface ForumMemberRow {
  id: number
  display_name: string
  slug: string
  email: string
  role: ForumMemberRole
  status: ForumMemberStatus
  /** Whether they confirmed at all — drives the "unconfirmed" tag. */
  verified: boolean
  /**
   * WHEN they confirmed their address, or null.
   *
   * Distinct from `last_seen_at`: clicking a link in a confirmation email is
   * not a session, so a member can be verified and still have never been
   * "seen". Those two being different is the normal state right after signup,
   * not a fault.
   */
  email_verified_at: string | null
  posts_count: number
  approved_posts_count: number
  banned_until: string | null
  ban_reason: string | null
  /**
   * Last activity on the SITE — written by sign-in and by the authenticated
   * heartbeat, never by registration or by confirming an address.
   */
  last_seen_at: string | null
  created_at: string | null
  /**
   * The address this account registered from, as text, or null.
   *
   * Stored as varbinary(16) and read back by ForumUser::registrationIpText().
   * It is NOT a current address: it is where the account was opened, and
   * nothing updates it on a later sign-in.
   */
  registration_ip: string | null
  /** Which claim `registration_ip` came from. See {@link SignupIpSource}. */
  registration_ip_source: SignupIpSource | null
  /** ISO-3166 alpha-2. Often present before the rest: Cloudflare states it for free. */
  registration_country_code: string | null
  /** The country's NAME, which only the paid lookup supplies. */
  registration_country: string | null
  /**
   * The country the member CHOSE on the registration form, and its English
   * name derived from that code.
   *
   * Beside `registration_country_code` above, never folded into it: that one is
   * a MEASUREMENT (a geo provider placed their address), this one is a CLAIM
   * (the member said so). The interesting row is the one where they disagree —
   * an address in Frankfurt and a member who says Austria is either a traveller
   * or a VPN — and collapsing the two loses both readings.
   *
   * Null is the normal case: the field is optional on the form, and every
   * member who registered before it existed has none.
   */
  declared_country_code: string | null
  declared_country: string | null
  registration_region: string | null
  registration_city: string | null
  /**
   * WHAT they registered from, beside where.
   *
   * Recorded ONCE, at registration, and never refreshed on a later sign-in —
   * this answers "what did they register from", and overwriting it each login
   * would answer a different question. Null on a row written before the column
   * and on a client that sent nothing.
   */
  registration_device: DeviceProfile | null
  /** The same profile as one line, built server-side. Empty when unnameable. */
  registration_device_summary: string
  site: { id: number; name: string } | null
}
