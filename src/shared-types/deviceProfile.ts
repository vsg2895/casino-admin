// ── What a visitor's browser was, at the moment they signed up ──────────────
//
// Recorded beside the IP and country already on `newsletters` and
// `forum_users`: the country answers WHERE a signup came from, this answers
// WHAT it came from. Together they are how an operator tells a real phone in
// Poland from a headless browser in a datacentre.
//
// The shape is owned by `App\Support\DeviceProfile` on the server, which is the
// only thing that writes it. Every value here is already trimmed, capped and
// bounded; anything the browser sent that it did not recognise was dropped
// rather than stored, so a consumer never has to sanitise one of these again.
//
// EVERY FIELD IS OPTIONAL, and that is not defensiveness — it is what the data
// actually looks like. Safari and Firefox expose no `connection` at all,
// `memory_gb` is Chromium-only, and a visitor with JavaScript off sends nothing
// but a User-Agent. A missing key means "not reported", never "zero".

/** How the device classifies. `bot` is set from the User-Agent, not guessed. */
export type DeviceType = 'mobile' | 'tablet' | 'desktop' | 'bot'

/**
 * The Network Information API's report. Chromium only, so this is absent for
 * roughly half of real traffic — absence is not a slow connection.
 */
export interface DeviceConnection {
  /** The effective type the browser reports, not the physical link. */
  type?: 'slow-2g' | '2g' | '3g' | '4g'
  /** Estimated downlink, Mbit/s. */
  downlink?: number
  /** Estimated round-trip time, ms. */
  rtt?: number
  /** Whether the visitor asked for reduced data use. */
  save_data?: boolean
}

export interface DeviceProfile {
  /** The raw User-Agent, capped at 400 characters. */
  user_agent?: string
  type?: DeviceType
  /** e.g. `iOS 17.4.1`, `Windows NT 10.0`. Parsed from the UA, or a client hint. */
  os?: string
  /** e.g. `Chrome 131`, `Safari 17`. */
  browser?: string
  /** User-Agent Client Hints, where the browser supports them. */
  platform?: string
  model?: string

  /** `1440x900` — the screen, and the window the page was in. */
  screen?: string
  viewport?: string
  pixel_ratio?: number
  /** 0 on a mouse-driven machine; the giveaway for an iPad reporting as a Mac. */
  touch_points?: number
  cpu_cores?: number
  memory_gb?: number

  /** BCP-47 tags in the browser's own order, de-duplicated, max 8. */
  languages?: string[]
  /** IANA name, validated server-side. */
  timezone?: string
  color_scheme?: 'light' | 'dark'
  reduced_motion?: boolean
  connection?: DeviceConnection

  /**
   * The referring page's ORIGIN AND PATH. The query string is stripped before
   * storage — it carries whatever the previous page had in its URL, which on an
   * ad click is a click id and on a webmail page can be a session token.
   */
  referrer?: string
}

/**
 * What the browser POSTS with a signup form, before the server normalises it.
 *
 * Deliberately a different type from `DeviceProfile`: this is the raw report
 * and every field of it is a claim. The server trims, bounds and drops, so what
 * comes back out is not the same shape — `screen_width` + `screen_height`
 * become one `screen` string, and anything out of range is gone rather than
 * clamped.
 */
export interface DeviceReport {
  screen_width?: number
  screen_height?: number
  viewport_width?: number
  viewport_height?: number
  pixel_ratio?: number
  touch_points?: number
  cpu_cores?: number
  memory_gb?: number
  languages?: string[]
  timezone?: string
  color_scheme?: 'light' | 'dark'
  reduced_motion?: boolean
  connection?: DeviceConnection
  referrer?: string
  /** User-Agent Client Hints, where `navigator.userAgentData` exists. */
  platform?: string
  model?: string
  browser?: string
  os?: string
  type?: 'mobile' | 'tablet' | 'desktop'
}
