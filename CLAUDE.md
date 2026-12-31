# Admin Panel (Vue 3) — context for Claude Code

Private SPA. No SEO, no public exposure. The whole job is UX for managing content and
messaging across many registered sites.

Root context: [../CLAUDE.md](../CLAUDE.md) · Endpoints: [../docs/API.md](../docs/API.md) ·
Conventions: [../docs/CONVENTIONS.md](../docs/CONVENTIONS.md)

---

## What the panel manages

| Area | Screens |
|------|---------|
| **Sites** | list, register (one-time key modal), edit, rotate key, deactivate, **Show operated-by line** (inherit / on / off); per-site screens: Navigation, Authors, SEO patterns, Redirects, **Offer page texts** (`sites/:id/offer-page-copy` — every editable string on the offer page: buttons, the “Claim it in 3 steps” block, headings, the closing 18+ line. A picker at the top chooses the scope: the site's own wording, or **one casino's wording on this site**, which inherits every field left empty. Empty = what the grey placeholder shows, which is the site's value or the page's own text), Forum page, Guides, News, Cache |
| **Operator** | `/operator` — the ONE global parent brand: name, domain, postal address, network-wide operated-by switch. Feeds `{{operator_*}}` in the Verify Email template and the domain every verify link points at |
| **Content** | Casinos (+ Attach to Sites, + Countries), Special Offers, Categories, Countries, Reviews (moderation), CMS/Legal Pages, Social Links. The Casinos list has TWO exports and they are different things: **Export countries** is a three-column read (casino · how many countries · which), and **Export profiles** is the ~30-column operator-profile sheet meant to be edited and imported back. Both follow the screen's "Missing custom content for site" filter |
| **Email templates** | per site: Email Template (welcome), Verify Email, Promotion Email; plus the **global** Promotion-after-verification |
| **Bonus Templates** | `/bonus-templates` — standing campaigns: N days after someone verifies, one bonus email, once ever. List · editor (create and edit are ONE component) · `/bonus-templates/history` (`?template=<id>` scopes it). The campaign's **branding site** and its **recipient scope** are two different fields, labelled apart on purpose. **New campaign** is a SplitButton: *One casino* (the original, `{{bonus_*}}` placeholders) or *Several casinos* (`?layout=multi` — a list of offer rows, each a logo, its lines of terms and its own button). The layout is chosen on the way in because it decides which sections the editor shows, and is read-only afterwards |
| **Audience** | Newsletter (email), Newsletter Phones (SMS), Unsubscribes. The Newsletter list shows **Country**, **Declared** and **IP address** per subscriber. Country and Declared are two different kinds of fact and are two columns on purpose: the first is GEOLOCATED from the signup address (greyed when that address is one of our own hops), the second is what the subscriber CHOSE on the site's signup form. A dash under Declared is the ordinary case — the field is optional — and the row worth noticing is the one where the two disagree |
| **Users** | `/users` — the forum members (visitor accounts, NOT admins). Shows **Country** and **Registration IP** beside each account |
| **Delivery** | Schedules (email: the site's promotion / subscription / verify template, or custom HTML typed in the form + audience: newsletters / Custom Receivers / warmup + count + cooldown), **Email History** (schedules · verify · after-verification · bonus campaigns · warmup · SMS · UniOne runs, one tabbed section, each row deletable; the after-verification rows name WHICH campaign sent them, and the bonus tab keeps its `?template=` scope), Twilio Configs, SMS Templates, Warmup |
| **Email Providers** | sidebar group: SendGrid Keys + UniOne + Mailgun Credentials + Email Configs (stored SMTP) — the credential screens, one per transport. Rows AND routes are generated from `src/config/emailProviders.ts`; adding a provider is one entry there, and nothing else. Each keeps its own view and its own `api/*.ts`. Old top-level paths (`/sendgrid-keys`, `/unione`, `/mailgun-keys`, `/smtp-credentials`) redirect to `/email-providers/<key>` |
| **Custom Receivers** | sidebar group: Mailgun Receivers + Sendgrid Receivers + UniOne Receivers + Tags. The first two are one shared screen (`components/receivers/ReceiverListPanel.vue`) fed by `api/receiverLists.ts`; UniOne keeps its own screen (`views/customReceivers/UniOneReceivers.vue`, fed by `api/unione.ts`) because it carries the Send Emails flow. SendGrid Keys' receiver dialog is `components/receivers/ReceiverSettingsDialog.vue` |
| **Big Bright Day** | `/bbd/*` — the EVENTS company that replaced the bigbrightday.com casino site on 2026-12-30 (`src/bigbrightday`, `backend/app/BigBrightDay`). Events CRUD · Subscribers · Enquiries · the Announce screen. Its subscriber list is `bbd_subscribers`, **not** `newsletters`: no casino stream can reach those addresses, and there is deliberately **no way to add one** — every row carries the sentence its owner ticked, and an address typed in by an operator has none |
| **Account** | Change Password |

Routes live in `src/router/index.ts`; each area has a folder under `src/views/`.

---

## Site registration flow — the key UI pattern

1. "Register Domain" → modal: `name`, `slug`, `domain`, `revalidation_url`.
2. Submit → the backend creates the site and returns the **plain API key once**.
3. Show a one-time modal that explicitly says: **"Copy this key now — it will not be
   shown again. Paste it into your Next.js `.env.local` as `API_SITE_KEY`."**
4. The key is hashed in the DB and unrecoverable afterwards. A lost key can only be
   **rotated** (same one-time-display flow; the old key dies immediately).

Security UX rules:

- Any key or credential renders as `••••••••`. Never the real value.
- **Rotate Key** requires typing the site name to confirm.
- **Delete Site** requires double confirmation, and cascades to detach content.
- Provider credentials (SendGrid / Mailgun / Twilio) are never displayed after saving —
  the operator proves they work with the **Test** button, which sends a real message.

---

## Attachment UI pattern

The casino edit form is tabbed:

- **Details** — global fields (name, images, rating, bonuses, description, SEO).
- **Attach to Sites** — one row per registered site with a "show on this site" checkbox
  and the per-site overrides: `affiliate_url`, `position`, `featured`, `active`, plus an
  "apply to all selected" shortcut.
- **Bylines** — per attached site, saved on its own endpoint (`…/sites/{site}/byline`),
  never through sync.

Per-site **content** (description, meta, noindex) is edited on the Details tab of both the
casino and the special-offer edit pages, through `components/SiteContentPanel.vue`: a Site
picker whose first option is Default (the record's own fields, every site's fallback); any
other site shows only that site's override fields, saved on `…/site-contents/{site}`. The
picked site lives in `?site=<slug>`. **Content Coverage** (`views/contentCoverage/`) is the
casino/offer × site matrix; both lists filter by "Missing custom content for site".

Save posts the **full** attachment array to
`POST /api/v1/admin/casinos/{id}/sites/sync` — the backend replaces the pivot state in
one transaction. Do not emit per-row attach/detach calls from the form.

`components/attachments/SitesAttachmentTable.vue` is generic and is the component any
future many-to-many entity should reuse. It takes the entity type/id and a declarative
list of override fields, loads sites from `sitesStore`, and emits `update:attachments`.

---

## Technologies

Vue 3 (Composition API), Vite 7, TypeScript (strict), Pinia, Vue Router, Tailwind 4,
PrimeVue 4 (DataTable, Dialog, MultiSelect), TinyMCE (rich text), Chart.js + vue-chartjs,
Axios, `@vueuse/core`.

---

## Structure

```
src/
├── api/           one file per API surface — all go through client.ts
│                  auth, sites, casinos, casinoAttachments, casinoReviews, categories,
│                  countries, specialOffers,
│                  cmsPages, socialLinks, newsletter, newsletterPhones, smsTemplates,
│                  twilioConfigs, sendgridKeys, mailgunKeys, receiverLists, mailgunReceivers,
│                  sendgridReceivers, emailSchedules,
│                  siteEmailTemplates, siteVerifyEmails, sitePromotionEmails,
│                  bonusTemplates,
│                  verificationPromotion, warmupEmails, promotionHistory, unsubscribes,
│                  emailTemplateTypes, uploads, download
├── bigbrightday/   the events company's own section: api/ routes.ts views/
│                  (the arrangement src/perfume used until it was removed)
├── stores/        Pinia — auth, sites, casinos, categories, countries, specialOffers, cmsPages,
│                  newsletter, socialLinks   (only where state is genuinely shared)
├── views/         one folder per area (see the table above)
├── components/
│   ├── layout/        Sidebar, Topbar, AppLayout
│   ├── attachments/   SitesAttachmentTable.vue — REUSABLE
│   ├── modals/        ApiKeyDisplayModal.vue — one-time key display
│   └── forms/
├── router/index.ts
├── config/        runtime config
├── shared-types/  VENDORED copy of /shared/types — see below
├── types/
└── utils/
```

---

## `@shared/types` is vendored

`@shared/types` resolves to **`admin/src/shared-types/`**, not to `shared/types/` at the
repo root. Editing the root alone changes nothing here.

```bash
# 1. edit shared/types/<thing>.ts   ← source of truth
./scripts/sync-shared-types.sh      # 2. propagate
cd admin && npm run build           # 3. verify
```

---

## Conventions

- **`<script setup lang="ts">` only.** Never the Options API.
- **No `any`.** Import API shapes from `@shared/types` — never redeclare them locally.
- Components PascalCase · composables `useX()` in `use{X}.ts` · stores
  `use{Name}Store()` in `{name}Store.ts`.
- **Every request goes through `src/api/client.ts`**, which attaches the bearer token and
  handles `401 → logout`. Never call `axios` from a component.
- API JSON is snake_case; convert at the boundary, don't reshape the API.
- A Pinia store is for state more than one view needs. A one-off list doesn't need one.
- Long lists use PrimeVue DataTable with server-side paging where a `count` endpoint
  exists (`casinos/count`, `newsletters/count`, `schedule-history/count`, …).
- **Every paginated list is simple-paginated**: the listing returns no `meta.total`
  (`SimplePaginatedResponse<T>` from `@shared/types/pagination`, or `meta.has_more` on
  the hand-built forum / articles / UniOne endpoints). Size the paginator with
  `pagerMeta(pageWindow(list), count)` (or `handPageWindow`) from `utils/pagination.ts`,
  where `count` is the `/count` call made beside the listing. If that call fails, the
  pager still steps forward one page at a time. Anything that quotes a number (a badge,
  a stat tile, "delete N filtered") must show the count itself, never the pager's estimate.
- Queued work (imports) exposes a status endpoint — poll `…/imports/{import}` until
  `finished_at` and show real progress rather than a spinner.
- **An email template's artwork is a URL field with an UPLOAD beside it** —
  `components/forms/ImageUrlField.vue`, on the two promotion editors and the
  per-site override panel. Uploading posts to `/admin/uploads` (`type=banner`,
  WebP at 1600px, 5 MB ceiling) and writes an **absolute** URL back into the
  field, so the mail points at a host we control; pasting somebody else's URL
  still works and the field says which of the two it is holding.
  **Which** of our hosts is the `site-url` prop: the origin the mail is sent
  AS — the template's own site for the per-site promotion, `brand_site_url`
  (winpalack.com) for the after-verification one and its overrides, since that
  stream carries one brand for every recipient. The upload is written as
  `<site-url>/media/<path>`; every public site relays `/media/*` from the API's
  storage disk (`src/app/media/[...path]/route.ts`), so the bytes are the same
  file and only the host in the inbox changes — the sending domain instead of
  the API host all 32 sites share. Omit the prop and the API's own
  `…/storage/<path>` URL is written, as before. The thumbnail under the field
  resolves a `/media/` URL back to storage, because the file is on the API
  immediately but on the site only after that site is redeployed.
  It is not `ImageDropzone`: that one v-models a stored PATH, and an inbox
  cannot resolve `uploads/banner/x.webp`.
- **An address shown beside a signup is shown with its SOURCE.** The Newsletter
  and Users lists each carry a Country and an IP column, rendered through
  `utils/signupOrigin.ts`. Both public endpoints are called by the site's own
  Next.js server through Cloudflare, which re-states `CF-Connecting-IP` for
  whoever called it — so an address with no claim behind it (`remote_addr`, or
  none at all) is OUR hop and the country beside it names a datacentre. Those
  rows are **greyed and labelled**, never hidden: a site that stopped
  forwarding `X-Visitor-IP` must not look like a site with no signups.
  `isAttributable()` is the one place that rule lives.
- **Every destructive action confirms through `components/ConfirmDeleteDialog.vue`.**
  Never `window.confirm()`: it renders its buttons in the OS language (an English panel
  asking over "Отменить / OK"), blocks the page so nothing can show progress, and cannot
  emphasise what is about to be destroyed. Never a hand-rolled `<Dialog>` either — the
  43 call sites were six different widths before they were unified. The question is the
  default slot, the consequence is `note`, and `loading` stays with the CALLER so the
  dialog does not close over a failed request.

## Auth flow

1. `POST /api/v1/admin/auth/login` → Sanctum token.
2. Stored in `authStore` + localStorage.
3. Axios interceptor adds `Authorization: Bearer {token}`.
4. `401` → auto-logout → redirect to `/login`.
5. Changing the password revokes **every** token, the current one included, and returns a
   replacement. `authStore.changePassword()` stores it through the same `persistSession()`
   helper `login()` uses — call the store, never `api/auth.changePassword` directly, or the
   screen signs itself out on its next request.

---

## Commands

```bash
pnpm dev            # http://localhost:5173
npm run build       # vue-tsc -b + vite build — THE verification gate
pnpm preview
```

`npm run build` is the single most valuable check in the repo: it type-checks the whole
SPA and is what catches a shared type that drifted from a changed Laravel API Resource.
Run it after **any** change that touches the API contract, and before reporting work as
done — there is no CI.
