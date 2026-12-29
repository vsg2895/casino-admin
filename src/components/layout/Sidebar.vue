<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/authStore'
import { emailProviderPath, emailProviderSections } from '@/config/emailProviders'

const router = useRouter()
const auth = useAuthStore()

interface NavItem {
  label: string
  to: string
  icon: string
}

/** Sorted the way an operator reads a menu: by label, A→Z, case-ignored. */
function byLabel<T extends { label: string }>(entries: T[]): T[] {
  return [...entries].sort((a, b) => a.label.localeCompare(b.label, 'en', { sensitivity: 'base' }))
}

/**
 * A collapsible group of nav items.
 *
 * The FIRST grouping in this sidebar, added with the community forum. The flat
 * list had reached 29 entries; four more top-level rows for Moderation,
 * Discussions, Boards and the rest would have pushed it to 33 and made the
 * whole menu harder to scan for the sake of one feature.
 *
 * Grouped so far: the forum, Custom Receivers (the Mailgun, SendGrid and
 * UniOne address lists) and Email Providers (the credentials that mail them). Grouping everything else at the same time would be a large,
 * unrequested reshuffle of a menu people already know by position — the
 * pattern is here now, and the rest can adopt it when someone asks.
 */
interface NavGroup {
  label: string
  icon: string
  /** Any child route matching this prefix keeps the group open. */
  match: string
  children: NavItem[]
}

const navItems: NavItem[] = [
  { label: 'Casinos',        to: '/casinos',        icon: 'pi-th-large' },
  { label: 'Special Offers', to: '/special-offers', icon: 'pi-percentage' },
  { label: 'Special Offers Visitors Ip Info', to: '/special-offer-visitors', icon: 'pi-map-marker' },
  { label: 'Content Coverage', to: '/content-coverage', icon: 'pi-table' },
  { label: 'Categories',     to: '/categories',     icon: 'pi-tags' },
  { label: 'Bonus Categories', to: '/bonus-categories', icon: 'pi-gift' },
  { label: 'Free Spins Types', to: '/free-spins-types', icon: 'pi-replay' },
  { label: 'Countries',      to: '/countries',      icon: 'pi-globe' },
  { label: 'Users',          to: '/users',          icon: 'pi-users' },
  { label: 'Reviews',        to: '/reviews',        icon: 'pi-star' },
  { label: 'Newsletter',     to: '/newsletter',     icon: 'pi-envelope' },
  { label: 'Phone Newsletters', to: '/newsletter-phones', icon: 'pi-mobile' },
  { label: 'SMS Templates', to: '/sms-templates', icon: 'pi-comment' },
  { label: 'Twilio Configs', to: '/twilio-configs', icon: 'pi-key' },
  { label: 'Unsubscribes',   to: '/unsubscribes',   icon: 'pi-ban' },
  { label: 'Subscription Emails', to: '/email-templates', icon: 'pi-inbox' },
  { label: 'Verify Email', to: '/verify-emails', icon: 'pi-verified' },
  { label: 'Promotion Emails', to: '/promotion-emails', icon: 'pi-megaphone' },
  { label: 'Promotion After Verification', to: '/promotion-after-verification', icon: 'pi-verified' },
  { label: 'Bonus Templates', to: '/bonus-templates', icon: 'pi-gift' },
  { label: 'Schedule Setting', to: '/schedules',        icon: 'pi-clock' },
  { label: 'Validate Email', to: '/validate-email', icon: 'pi-check-circle' },
  { label: 'Email Validation Stats', to: '/email-validation-stats', icon: 'pi-chart-bar' },
  { label: 'Email Validation Log', to: '/email-validation', icon: 'pi-list' },
  // SendGrid Keys, UniOne, Mailgun Credentials and Email Configs used to sit
  // here as four separate rows. They are the Email Providers group now, built
  // from config/emailProviders.ts further down.
  { label: 'Warmup', to: '/warmup', icon: 'pi-sun' },
  // One entry for every email log — promotion, after-verification and warmup
  // are tabs inside it. Two separate "… History" entries in different parts of
  // this list were how an operator ended up checking an address three times.
  { label: 'Email History', to: '/email-history', icon: 'pi-history' },
  { label: 'Social Links',   to: '/social-links',   icon: 'pi-share-alt' },
  { label: 'Pages',          to: '/pages',          icon: 'pi-file' },
  { label: 'Sites',          to: '/sites',          icon: 'pi-server' },
  // The parent brand behind every site: the name, domain and postal address
  // the verify emails carry. Next to Sites because it is what they share.
  { label: 'Operator',       to: '/operator',       icon: 'pi-building' },
  { label: 'Change Password', to: '/change-password', icon: 'pi-lock' },
]

const navGroups: NavGroup[] = [
  {
    label: 'Forum',
    icon: 'pi-comments',
    match: '/forum',
    children: [
      { label: 'Moderation',   to: '/forum/moderation',   icon: 'pi-flag' },
      // Member-written posts, every status — the browse view that sits beside
      // the triage queue above.
      { label: 'Member Posts', to: '/forum/member-posts', icon: 'pi-user-edit' },
      { label: 'Discussions',  to: '/forum/articles',     icon: 'pi-book' },
      { label: 'Boards',       to: '/forum/boards',       icon: 'pi-sitemap' },
    ],
  },
  {
    // The three receiver lists, one per provider. Each is mailed only by its own
    // provider's credentials (Mailgun Credentials + Email Configs, SendGrid Keys,
    // UniOne keys), and each keeps its own screen — the group is a menu, not a
    // merge of the lists.
    label: 'Custom Receivers',
    icon: 'pi-users',
    match: '/custom-receivers',
    children: [
      { label: 'Mailgun Receivers',  to: '/custom-receivers/mailgun',  icon: 'pi-users' },
      { label: 'Sendgrid Receivers', to: '/custom-receivers/sendgrid', icon: 'pi-users' },
      { label: 'UniOne Receivers',   to: '/custom-receivers/unione',   icon: 'pi-address-book' },
      // Covers Warmup as well as the lists above; it sits here because this is
      // where tags are applied, and the screen itself says which list each
      // count belongs to.
      { label: 'Tags',               to: '/custom-receivers/tags',     icon: 'pi-tag' },
    ],
  },
  {
    /*
     * Everything that can SEND: one row per provider whose credentials the
     * panel stores. Generated from config/emailProviders.ts, which the router
     * reads too — a new provider appears here by being added there, never by
     * editing this file.
     *
     * Each row is still its own screen. The group is a menu, not a merge: a
     * SendGrid key, a UniOne key, a Mailgun credential and an SMTP server
     * have almost nothing in common beyond being a way out to the internet.
     */
    label: 'Email Providers',
    icon: 'pi-send',
    match: '/email-providers',
    children: emailProviderSections.map((provider) => ({
      label: provider.label,
      to: emailProviderPath(provider),
      icon: provider.icon,
    })),
  },
  {
    // Big Glow Day — the perfume store (src/perfume): its own tables, API and
    // pages; nothing in it is a casino site.
    label: 'Big Glow Day',
    icon: 'pi-sparkles',
    match: '/perfume',
    children: [
      { label: 'Orders',         to: '/perfume/orders',         icon: 'pi-shopping-cart' },
      { label: 'Subscribers',    to: '/perfume/subscribers',    icon: 'pi-users' },
      // The shop's own opt-outs. The top-level Unsubscribes entry is the
      // casino network's and lists nothing from here.
      { label: 'Unsubscribes',   to: '/perfume/unsubscribes',   icon: 'pi-ban' },
      { label: 'Products',       to: '/perfume/products',       icon: 'pi-box' },
      { label: 'Brands',         to: '/perfume/brands',         icon: 'pi-bookmark' },
      { label: 'Sections',       to: '/perfume/categories',     icon: 'pi-tags' },
      { label: 'Scent notes',    to: '/perfume/scent-notes',    icon: 'pi-star' },
      { label: 'Scent families', to: '/perfume/scent-families', icon: 'pi-sitemap' },
      { label: 'Perfumers',      to: '/perfume/perfumers',      icon: 'pi-user' },
      { label: 'Home page',      to: '/perfume/home',           icon: 'pi-home' },
      { label: 'Footer links',   to: '/perfume/navigation',     icon: 'pi-bars' },
      { label: 'Stores',         to: '/perfume/stores',         icon: 'pi-map-marker' },
      { label: 'Pages',          to: '/perfume/pages',          icon: 'pi-file' },
      { label: 'Settings',       to: '/perfume/settings',       icon: 'pi-cog' },
    ],
  },
]

/**
 * The menu, in ONE alphabetical order.
 *
 * Groups used to render as a block above the flat items, which meant the
 * alphabet restarted halfway down and "Email Providers" sat nowhere near
 * "Email History". A single sorted list is the only arrangement where a
 * label's position can be guessed from its first letter, so groups and links
 * are interleaved and each group's children are sorted the same way.
 */
type NavEntry = { kind: 'group'; group: NavGroup } | { kind: 'link'; item: NavItem }

const navEntries: NavEntry[] = byLabel([
  ...navGroups.map((group): NavEntry & { label: string } => ({
    kind: 'group',
    group: { ...group, children: byLabel(group.children) },
    label: group.label,
  })),
  ...navItems.map((item): NavEntry & { label: string } => ({ kind: 'link', item, label: item.label })),
])

// Open when the current route is inside the group, so arriving by deep link or
// refresh never leaves the active item hidden inside a collapsed section.
const open = ref<Record<string, boolean>>(
  Object.fromEntries(navGroups.map((g) => [g.label, router.currentRoute.value.path.startsWith(g.match)])),
)

function toggle(group: NavGroup): void {
  open.value[group.label] = !open.value[group.label]
}

async function handleLogout(): Promise<void> {
  await auth.logout()
  await router.push({ name: 'login' })
}
</script>

<template>
  <aside class="flex h-screen w-64 flex-shrink-0 flex-col bg-gray-900 text-white">
    <!-- Brand -->
    <div class="flex h-16 items-center gap-3 px-6 border-b border-gray-700">
      <div class="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600">
        <i class="pi pi-briefcase text-white text-sm" />
      </div>
      <span class="text-sm font-semibold tracking-wide">Casino Admin</span>
    </div>

    <!-- Nav -->
    <nav class="flex-1 overflow-y-auto py-4">
      <ul class="space-y-0.5 px-3">
        <!-- One alphabetical list: a group and a link are the same row to
             somebody scanning for a word. -->
        <template v-for="entry in navEntries" :key="entry.kind === 'group' ? entry.group.label : entry.item.to">
        <li v-if="entry.kind === 'group'">
          <button
            type="button"
            class="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-gray-400
                   hover:bg-gray-800 hover:text-white transition-colors"
            :aria-expanded="open[entry.group.label]"
            @click="toggle(entry.group)"
          >
            <i :class="['pi', entry.group.icon, 'text-base w-4 text-center']" />
            <span class="flex-1 text-left">{{ entry.group.label }}</span>
            <i :class="['pi', open[entry.group.label] ? 'pi-chevron-down' : 'pi-chevron-right', 'text-xs']" />
          </button>
          <ul v-show="open[entry.group.label]" class="mt-0.5 space-y-0.5 border-l border-gray-700 pl-3 ml-5">
            <li v-for="child in entry.group.children" :key="child.to">
              <RouterLink
                :to="child.to"
                class="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-gray-400
                       hover:bg-gray-800 hover:text-white transition-colors"
                active-class="bg-gray-800 text-white"
              >
                <i :class="['pi', child.icon, 'text-sm w-4 text-center']" />
                {{ child.label }}
              </RouterLink>
            </li>
          </ul>
        </li>

        <li v-else>
          <RouterLink
            :to="entry.item.to"
            class="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-gray-400
                   hover:bg-gray-800 hover:text-white transition-colors"
            active-class="bg-gray-800 text-white"
          >
            <i :class="['pi', entry.item.icon, 'text-base w-4 text-center']" />
            {{ entry.item.label }}
          </RouterLink>
        </li>
        </template>
      </ul>
    </nav>

    <!-- Logout -->
    <div class="border-t border-gray-700 p-3">
      <button
        class="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-gray-400
               hover:bg-gray-800 hover:text-white transition-colors"
        @click="handleLogout"
      >
        <i class="pi pi-sign-out text-base w-4 text-center" />
        Logout
      </button>
    </div>
  </aside>
</template>
