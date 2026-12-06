import type { RouteRecordRaw } from 'vue-router'

/**
 * EMAIL PROVIDERS — the single registry behind the sidebar group and its routes.
 *
 * Every transport whose credentials the panel manages used to be its own
 * top-level menu entry (SendGrid Keys, UniOne, Mailgun Credentials, Email
 * Configs). They are four screens answering one question — "what can send
 * mail?" — so they are one collapsible group now, the same shape as Custom
 * Receivers.
 *
 * ADDING THE NEXT PROVIDER is one entry in the array below: the routes and the
 * sidebar row are both derived from it, so neither router/index.ts nor
 * Sidebar.vue has to be touched, and the two can never drift apart.
 *
 * What this is NOT: a merge of the screens. Each provider keeps its own
 * component, its own API module and its own endpoints. A provider's API has
 * its own shape — regions, sending domains, webhooks, an SMTP host — and a
 * shared "credential" screen is exactly how that stops being expressible.
 */
export interface EmailProviderSection {
  /**
   * Stable id: the last path segment AND the route-name suffix. It is in URLs
   * people bookmark, so pick it once and leave it alone.
   */
  key: string
  /** The sidebar row's text. */
  label: string
  /**
   * The Topbar heading, when it differs from the sidebar label. Only Mailgun
   * does: the menu has always said "Mailgun Credentials" while the page has
   * always been headed "Mailgun Keys", and grouping them is no reason to
   * rename a screen under the operator.
   */
  title?: string
  /** PrimeIcons class, e.g. `pi-key`. */
  icon: string
  /** Lazy route component — the same dynamic import the flat route used. */
  component: () => Promise<unknown>
  /**
   * The top-level path this section lived at before the group existed, kept
   * alive as a redirect because it is bookmarked. Omit both legacy fields for
   * a provider added from here on — it never had an old address.
   */
  legacyPath?: string
  /** The old route name, kept on the redirect so a `{ name }` push resolves. */
  legacyName?: string
}

/**
 * Order is the order these sat in the flat menu, so nobody has to relearn a
 * position. Email Configs stays last: it is the "our own SMTP server" case
 * rather than a third-party API.
 */
export const emailProviderSections: EmailProviderSection[] = [
  {
    key: 'sendgrid',
    label: 'SendGrid Keys',
    icon: 'pi-key',
    component: () => import('@/views/sendgridKeys/List.vue'),
    legacyPath: 'sendgrid-keys',
    legacyName: 'sendgrid-keys',
  },
  {
    key: 'unione',
    label: 'UniOne',
    icon: 'pi-send',
    component: () => import('@/views/unione/Keys.vue'),
    legacyPath: 'unione',
    legacyName: 'unione',
  },
  {
    key: 'mailgun',
    label: 'Mailgun Credentials',
    title: 'Mailgun Keys',
    icon: 'pi-key',
    component: () => import('@/views/mailgunKeys/List.vue'),
    legacyPath: 'mailgun-keys',
    legacyName: 'mailgun-keys',
  },
  {
    key: 'smtp',
    label: 'Email Configs',
    icon: 'pi-server',
    component: () => import('@/views/smtpCredentials/List.vue'),
    legacyPath: 'smtp-credentials',
    legacyName: 'smtp-credentials',
  },
]

/** `/email-providers/sendgrid` — the one place this path is spelled. */
export function emailProviderPath(section: EmailProviderSection): string {
  return `/email-providers/${section.key}`
}

/** `email-providers-sendgrid` — the one place this route name is spelled. */
export function emailProviderRouteName(section: EmailProviderSection): string {
  return `email-providers-${section.key}`
}

/**
 * Route records for the group, spread into the authenticated layout's children
 * in router/index.ts. Paths are relative to `/`, matching every sibling there.
 *
 * Each section yields its own page plus, when it had one, a redirect from the
 * address it used to live at — the same courtesy `/mailgun-receivers` got when
 * Custom Receivers was grouped. `/email-providers` itself lands on the first
 * section rather than 404-ing, because the sidebar's group header is a toggle
 * and a hand-typed bare path should still go somewhere.
 */
export const emailProviderRoutes: RouteRecordRaw[] = [
  ...emailProviderSections.flatMap((section): RouteRecordRaw[] => {
    const name = emailProviderRouteName(section)

    const records: RouteRecordRaw[] = [
      {
        path: `email-providers/${section.key}`,
        name,
        component: section.component,
        meta: { requiresAuth: true, title: section.title ?? section.label },
      },
    ]

    if (section.legacyPath !== undefined) {
      records.push({
        path: section.legacyPath,
        name: section.legacyName,
        redirect: { name },
      })
    }

    return records
  }),
  {
    path: 'email-providers',
    name: 'email-providers',
    redirect: { name: emailProviderRouteName(emailProviderSections[0]) },
  },
]
