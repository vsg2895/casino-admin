import { createRouter, createWebHistory } from 'vue-router'
import { bigBrightDayRoutes } from '@/bigbrightday/routes'
import { useAuthStore } from '@/stores/authStore'
import { emailProviderRoutes } from '@/config/emailProviders'

declare module 'vue-router' {
  interface RouteMeta {
    requiresAuth?: boolean
    title?: string
  }
}

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: () => import('@/views/auth/Login.vue'),
      meta: { requiresAuth: false },
    },
    {
      path: '/forgot-password',
      name: 'forgot-password',
      component: () => import('@/views/auth/ForgotPassword.vue'),
      meta: { requiresAuth: false },
    },
    {
      // Opened from the emailed link, which carries ?token= and ?email=.
      // The API builds this URL from FRONTEND_URL — see AppServiceProvider.
      path: '/reset-password',
      name: 'reset-password',
      component: () => import('@/views/auth/ResetPassword.vue'),
      meta: { requiresAuth: false },
    },
    {
      path: '/',
      component: () => import('@/components/layout/AppLayout.vue'),
      meta: { requiresAuth: true },
      redirect: '/casinos',
      children: [
        {
          path: 'sites',
          name: 'sites',
          component: () => import('@/views/sites/List.vue'),
          meta: { requiresAuth: true, title: 'Sites' },
        },
        {
          // Nested under the site: a menu belongs to exactly one domain.
          path: 'sites/:id/navigation',
          name: 'site-navigation',
          component: () => import('@/views/sites/Navigation.vue'),
          meta: { requiresAuth: true, title: 'Navigation' },
        },
        {
          path: 'sites/:id/seo-templates',
          name: 'site-seo-templates',
          component: () => import('@/views/sites/SeoTemplates.vue'),
          meta: { requiresAuth: true, title: 'SEO patterns' },
        },
        {
          // Every editable string on this site's offer pages, site-wide or for
          // one casino. Nested under the site: the wording belongs to one
          // domain, the same reason navigation and the SEO patterns are.
          path: 'sites/:id/offer-page-copy',
          name: 'site-offer-page-copy',
          component: () => import('@/views/sites/OfferPageCopy.vue'),
          meta: { requiresAuth: true, title: 'Offer page texts' },
        },
        {
          path: 'sites/:id/redirects',
          name: 'site-redirects',
          component: () => import('@/views/sites/Redirects.vue'),
          meta: { requiresAuth: true, title: 'Redirects' },
        },
        {
          // The forum page's rules. Nested under the site: the page belongs to
          // exactly one domain, the same reason navigation is.
          path: 'sites/:id/forum',
          name: 'site-forum',
          component: () => import('@/views/sites/Forum.vue'),
          meta: { requiresAuth: true, title: 'Forum page' },
        },
        {
          // The people behind one site's bylines — per site, like guides.
          path: 'sites/:id/authors',
          name: 'site-authors',
          component: () => import('@/views/sites/Authors.vue'),
          meta: { requiresAuth: true, title: 'Authors' },
        },
        {
          path: 'sites/:id/guides',
          name: 'site-guides',
          component: () => import('@/views/sites/Articles.vue'),
          meta: { requiresAuth: true, title: 'Guides', articleType: 'guide' },
        },
        {
          // The SAME screen as guides. The two sections differ only in their
          // labels, their feature flag and the minimum-count rule, so one
          // component reads those from route meta rather than existing twice
          // and drifting apart.
          path: 'sites/:id/news',
          name: 'site-news',
          component: () => import('@/views/sites/Articles.vue'),
          meta: { requiresAuth: true, title: 'News', articleType: 'news' },
        },
        {
          path: 'sites/:id/cache',
          name: 'site-cache',
          component: () => import('@/views/sites/CacheHealth.vue'),
          meta: { requiresAuth: true, title: 'Cache & revalidation' },
        },
        {
          path: 'email-templates',
          name: 'email-templates',
          component: () => import('@/views/sites/EmailTemplates.vue'),
          meta: { requiresAuth: true, title: 'Subscription Emails' },
        },
        {
          path: 'sites/:siteId/email-template',
          name: 'sites-email-template',
          component: () => import('@/views/sites/EmailTemplate.vue'),
          meta: { requiresAuth: true, title: 'Subscription Email' },
        },
        {
          path: 'verify-emails',
          name: 'verify-emails',
          component: () => import('@/views/sites/VerifyEmails.vue'),
          meta: { requiresAuth: true, title: 'Verify Email' },
        },
        {
          path: 'sites/:siteId/verify-email',
          name: 'sites-verify-email',
          component: () => import('@/views/sites/VerifyEmail.vue'),
          meta: { requiresAuth: true, title: 'Verify Email' },
        },
        {
          // The ONE global operator row — the parent brand behind every site.
          // No :siteId, by design; a site's own override of the operated-by
          // line is a field on its edit form instead.
          path: 'operator',
          name: 'operator',
          component: () => import('@/views/operator/Edit.vue'),
          meta: { requiresAuth: true, title: 'Operator' },
        },
        {
          /*
           * The post-verification promotion — no :siteId, by design: this
           * stream carries ONE brand for every recipient.
           *
           * It was a single form until 2026-12-28 and is a LIST now, so a
           * campaign can be written per country and per free-spin type. The
           * bare path is the list; the editor is addressed by id.
           */
          path: 'promotion-after-verification',
          name: 'promotion-after-verification',
          component: () => import('@/views/verificationPromotion/List.vue'),
          meta: { requiresAuth: true, title: 'Promotion After Verification' },
        },
        {
          // Declared BEFORE the `:id` route, or `create` would be read as one.
          path: 'promotion-after-verification/create',
          name: 'promotion-after-verification-create',
          component: () => import('@/views/verificationPromotion/Edit.vue'),
          meta: { requiresAuth: true, title: 'New Campaign' },
        },
        {
          // Its send history — the stream mails with nobody pressing anything,
          // so the log is the only place an outcome is visible. Same shape as
          // Warmup History, and reached from the settings screen above.
          path: 'promotion-after-verification/history',
          name: 'promotion-after-verification-history',
          redirect: { name: 'email-history', query: { tab: 'post-verification' } },
        },
        {
          // The editor, addressed by id. AFTER `history` and `create`, which
          // are literal segments a `:id` pattern would otherwise swallow.
          path: 'promotion-after-verification/:id',
          name: 'promotion-after-verification-edit',
          component: () => import('@/views/verificationPromotion/Edit.vue'),
          meta: { requiresAuth: true, title: 'Promotion After Verification' },
        },
        {
          /*
           * Bonus Template Builder — standing campaigns.
           *
           * No :siteId anywhere: a campaign's BRANDING site and its RECIPIENT
           * SCOPE are both fields on the campaign, and they are usually
           * different things. See @shared/types/bonusTemplate.
           */
          path: 'bonus-templates',
          name: 'bonus-templates',
          component: () => import('@/views/bonusTemplates/List.vue'),
          meta: { requiresAuth: true, title: 'Bonus Templates' },
        },
        {
          /*
           * The send log, which now lives in the combined Email History beside
           * the other streams' logs rather than on a page of its own.
           *
           * Kept as a route so the four links already pointing here — from the
           * campaign list and from the editor — keep working, exactly as the
           * post-verification, schedule and warmup histories were kept.
           *
           * A FUNCTION rather than a literal redirect, because this one carries
           * something: `?template=<id>` scopes the log to one campaign, and a
           * literal `redirect: { query: { tab: 'bonus' } }` REPLACES the query
           * rather than adding to it — the campaign would be dropped on the way
           * and every one of those links would land on the whole stream.
           */
          path: 'bonus-templates/history',
          name: 'bonus-template-history',
          redirect: (to) => ({
            name: 'email-history',
            query: { ...to.query, tab: 'bonus' },
          }),
        },
        {
          // Create and edit are ONE component: the fields, the live preview and
          // the placeholder table are identical, and the only difference is
          // whether a saved row exists yet.
          path: 'bonus-templates/new',
          name: 'bonus-template-create',
          component: () => import('@/views/bonusTemplates/Edit.vue'),
          meta: { requiresAuth: true, title: 'New Bonus Campaign' },
        },
        {
          // Declared AFTER the literal segments above, or 'new' and 'history'
          // would be read as campaign ids.
          path: 'bonus-templates/:id',
          name: 'bonus-template-edit',
          component: () => import('@/views/bonusTemplates/Edit.vue'),
          meta: { requiresAuth: true, title: 'Bonus Campaign' },
        },
        {
          path: 'promotion-emails',
          name: 'promotion-emails',
          component: () => import('@/views/sites/PromotionEmails.vue'),
          meta: { requiresAuth: true, title: 'Promotion Emails' },
        },
        {
          path: 'sites/:siteId/promotion-email',
          name: 'sites-promotion-email',
          component: () => import('@/views/sites/PromotionEmail.vue'),
          meta: { requiresAuth: true, title: 'Promotion Email' },
        },
        {
          path: 'casinos',
          name: 'casinos',
          component: () => import('@/views/casinos/List.vue'),
          meta: { requiresAuth: true, title: 'Casinos' },
        },
        {
          path: 'casinos/create',
          name: 'casinos-create',
          component: () => import('@/views/casinos/Create.vue'),
          meta: { requiresAuth: true, title: 'New Casino' },
        },
        {
          path: 'casinos/:id/edit',
          name: 'casinos-edit',
          component: () => import('@/views/casinos/Edit.vue'),
          meta: { requiresAuth: true, title: 'Edit Casino' },
        },
        {
          path: 'content-coverage',
          name: 'content-coverage',
          component: () => import('@/views/contentCoverage/Index.vue'),
          meta: { requiresAuth: true, title: 'Content Coverage' },
        },
        {
          path: 'special-offers',
          name: 'special-offers',
          component: () => import('@/views/specialOffers/List.vue'),
          meta: { requiresAuth: true, title: 'Special Offers' },
        },
        {
          path: 'special-offers/create',
          name: 'special-offers-create',
          component: () => import('@/views/specialOffers/Create.vue'),
          meta: { requiresAuth: true, title: 'New Special Offer' },
        },
        {
          path: 'special-offers/:id/edit',
          name: 'special-offers-edit',
          component: () => import('@/views/specialOffers/Edit.vue'),
          meta: { requiresAuth: true, title: 'Edit Special Offer' },
        },
        {
          /*
           * Its own top-level path, NOT nested under special-offers/.
           * `special-offers/visitors` would be matched by the
           * `special-offers/:id/edit` pattern's sibling `:id` segment in some
           * orderings, and a route that resolves by luck of declaration order
           * is a route that breaks the next time this list is sorted.
           */
          path: 'special-offer-visitors',
          name: 'special-offer-visitors',
          component: () => import('@/views/specialOfferVisits/List.vue'),
          meta: { requiresAuth: true, title: 'Special Offers Visitors Ip Info' },
        },
        {
          path: 'categories',
          name: 'categories',
          component: () => import('@/views/categories/List.vue'),
          meta: { requiresAuth: true, title: 'Categories' },
        },
        {
          path: 'countries',
          name: 'countries',
          component: () => import('@/views/countries/List.vue'),
          meta: { requiresAuth: true, title: 'Countries' },
        },
        /*
         * The community forum — a different feature from the Reviews section
         * above, which is the per-casino review feed that used to live at
         * /forum on the public site.
         *
         * Registered as three ROOT routes under a /forum prefix rather than
         * nested under sites/:id, because the moderation queue is cross-cutting
         * (one backlog across the network) and the other two carry their own
         * site picker. They appear in the sidebar's first collapsible group.
         */
        {
          path: 'forum/moderation',
          name: 'forum-moderation',
          component: () => import('@/views/forum/Moderation.vue'),
          meta: { requiresAuth: true, title: 'Forum Moderation' },
        },
        {
          path: 'forum/member-posts',
          name: 'forum-member-posts',
          component: () => import('@/views/forum/MemberPosts.vue'),
          meta: { requiresAuth: true, title: 'Member Posts' },
        },
        {
          path: 'forum/articles',
          name: 'forum-articles',
          component: () => import('@/views/forum/Articles.vue'),
          meta: { requiresAuth: true, title: 'Forum Discussions' },
        },
        {
          path: 'forum/boards',
          name: 'forum-boards',
          component: () => import('@/views/forum/Boards.vue'),
          meta: { requiresAuth: true, title: 'Forum Boards' },
        },
        /*
         * Registered visitors.
         *
         * A TOP-LEVEL section rather than a child of Forum: accounts are not a
         * forum setting, and an operator looking for "who signed up" should not
         * have to know which feature created the account.
         */
        {
          path: 'users',
          name: 'users',
          component: () => import('@/views/users/List.vue'),
          meta: { requiresAuth: true, title: 'Users' },
        },
        {
          path: 'reviews',
          name: 'reviews',
          component: () => import('@/views/reviews/List.vue'),
          meta: { requiresAuth: true, title: 'Reviews' },
        },
        {
          path: 'newsletter',
          name: 'newsletter',
          component: () => import('@/views/newsletter/List.vue'),
          meta: { requiresAuth: true, title: 'Newsletter' },
        },
        {
          // Account-level, not content: it acts on the signed-in user rather
          // than on anything site-scoped, so it sits at the end of the nav
          // beside Sites rather than among the email screens it resembles.
          path: 'change-password',
          name: 'change-password',
          component: () => import('@/views/account/ChangePassword.vue'),
          meta: { requiresAuth: true, title: 'Change Password' },
        },
        {
          path: 'bonus-categories',
          name: 'bonus-categories',
          component: () => import('@/views/bonusCategories/List.vue'),
          meta: { requiresAuth: true, title: 'Bonus Categories' },
        },
        {
          // Global master data beside Bonus Categories, not a per-site screen:
          // what a bonus gives is a property of the offer. Nothing public
          // renders a free-spin type.
          path: 'free-spins-types',
          name: 'free-spins-types',
          component: () => import('@/views/freeSpinsTypes/List.vue'),
          meta: { requiresAuth: true, title: 'Free Spins Types' },
        },
        {
          path: 'validate-email',
          name: 'validate-email',
          component: () => import('@/views/emailValidation/Check.vue'),
        },
        {
          path: 'email-validation-stats',
          name: 'email-validation-stats',
          component: () => import('@/views/emailValidation/Stats.vue'),
        },
        {
          path: 'email-validation',
          name: 'email-validation',
          component: () => import('@/views/emailValidation/List.vue'),
        },
        {
          path: 'unsubscribes',
          name: 'unsubscribes',
          component: () => import('@/views/unsubscribes/List.vue'),
          meta: { requiresAuth: true, title: 'Unsubscribes' },
        },
        {
          // Standalone SMS list — backed by `newsletters_based_on_phone`, with no
          // relationship to the email newsletter above.
          path: 'newsletter-phones',
          name: 'newsletter-phones',
          component: () => import('@/views/newsletterPhone/List.vue'),
          meta: { requiresAuth: true, title: 'Newsletters Based on Phone' },
        },
        {
          path: 'sms-templates',
          name: 'sms-templates',
          component: () => import('@/views/smsTemplates/List.vue'),
          meta: { requiresAuth: true, title: 'SMS Templates' },
        },
        {
          path: 'twilio-configs',
          name: 'twilio-configs',
          component: () => import('@/views/twilioConfigs/List.vue'),
          meta: { requiresAuth: true, title: 'Twilio Configs' },
        },
        {
          path: 'schedules',
          name: 'schedules',
          component: () => import('@/views/schedules/List.vue'),
          meta: { requiresAuth: true, title: 'Schedule Setting' },
        },
        {
          /*
           * Email History — every email log behind one heading, a tab each.
           *
           * The three were separate sections in three parts of the sidebar,
           * which made "did this address get anything from us" a three-screen
           * question. The tab lives in `?tab=` so it can be linked and survives
           * a refresh.
           */
          path: 'email-history',
          name: 'email-history',
          component: () => import('@/views/emailHistory/Index.vue'),
          meta: { requiresAuth: true, title: 'Email History' },
        },
        {
          /*
           * The old per-history paths, kept as REDIRECTS rather than deleted.
           * They are bookmarked, and they are what the History buttons on the
           * Warmup and Promotion-after-verification screens point at.
           */
          path: 'promotion-history',
          name: 'promotion-history',
          // The Promotion tab is gone; its sends are listed, with more detail,
          // under Schedules.
          redirect: { name: 'email-history', query: { tab: 'schedules' } },
        },
        /*
         * Email Providers — SendGrid, UniOne, Mailgun and Email Configs, the
         * four credential screens, generated from the registry in
         * config/emailProviders.ts together with the sidebar group. Their old
         * top-level paths redirect in from there, and a new provider is added
         * in that file alone.
         *
         * The UniOne ADDRESS LIST is not one of them: it is under Custom
         * Receivers with the Mailgun and SendGrid lists. See that group below.
         */
        ...emailProviderRoutes,
        /*
         * Custom Receivers — three address lists, one per provider, grouped in
         * the sidebar. Mailgun and UniOne each used to be a top-level screen
         * (`mailgun-receivers`, `unione-receivers`); both paths stay as
         * REDIRECTS, because they are bookmarked.
         */
        {
          path: 'custom-receivers/mailgun',
          name: 'custom-receivers-mailgun',
          component: () => import('@/views/customReceivers/MailgunReceivers.vue'),
          meta: { requiresAuth: true, title: 'Mailgun Receivers' },
        },
        {
          path: 'custom-receivers/sendgrid',
          name: 'custom-receivers-sendgrid',
          component: () => import('@/views/customReceivers/SendgridReceivers.vue'),
          meta: { requiresAuth: true, title: 'Sendgrid Receivers' },
        },
        /*
         * The UniOne list. Same screen as before, same endpoints — only its
         * place in the menu changed, so the component moved to sit beside its
         * two siblings rather than under `views/unione/`.
         */
        {
          path: 'custom-receivers/unione',
          name: 'custom-receivers-unione',
          component: () => import('@/views/customReceivers/UniOneReceivers.vue'),
          meta: { requiresAuth: true, title: 'UniOne Receivers' },
        },
        /*
         * Tags live under Custom Receivers because that is where most of them
         * are applied — but they cover Warmup too, which is why the screen
         * reports counts per list rather than pretending to belong to one.
         */
        {
          path: 'custom-receivers/tags',
          name: 'receiver-tags',
          component: () => import('@/views/receiverTags/List.vue'),
          meta: { requiresAuth: true, title: 'Receiver Tags' },
        },
        {
          path: 'custom-receivers',
          name: 'custom-receivers',
          redirect: { name: 'custom-receivers-mailgun' },
        },
        {
          path: 'mailgun-receivers',
          name: 'mailgun-receivers',
          redirect: { name: 'custom-receivers-mailgun' },
        },
        {
          path: 'unione-receivers',
          name: 'unione-receivers',
          redirect: { name: 'custom-receivers-unione' },
        },
        {
          path: 'warmup',
          name: 'warmup',
          component: () => import('@/views/warmup/List.vue'),
          meta: { requiresAuth: true, title: 'Warmup' },
        },
        {
          path: 'warmup/history',
          name: 'warmup-history',
          redirect: { name: 'email-history', query: { tab: 'warmup' } },
        },
        {
          path: 'social-links',
          name: 'social-links',
          component: () => import('@/views/socialLinks/List.vue'),
          meta: { requiresAuth: true, title: 'Social Links' },
        },
        {
          path: 'pages',
          name: 'pages',
          component: () => import('@/views/cmsPages/List.vue'),
          meta: { requiresAuth: true, title: 'Pages' },
        },
        {
          path: 'pages/create',
          name: 'pages-create',
          component: () => import('@/views/cmsPages/Create.vue'),
          meta: { requiresAuth: true, title: 'New Page' },
        },
        {
          path: 'pages/:id/edit',
          name: 'pages-edit',
          component: () => import('@/views/cmsPages/Edit.vue'),
          meta: { requiresAuth: true, title: 'Edit Page' },
        },
        // Big Bright Day events company — its own section (src/bigbrightday).
        ...bigBrightDayRoutes,
      ],
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/',
    },
  ],
})

router.beforeEach((to) => {
  const auth = useAuthStore()

  if (to.meta.requiresAuth && !auth.isAuthenticated) {
    return { name: 'login' }
  }

  if (to.name === 'login' && auth.isAuthenticated) {
    return { name: 'casinos' }
  }
})

export default router
