/**
 * Big Bright Day — the events company's own admin section.
 *
 * EVERY ROUTE CARRIES `meta.requiresAuth`. The router's guard reads that flag
 * and nothing else — a route without it is reachable while signed out, which
 * on these screens means an unauthenticated browser listing the subscriber
 * table. It is not inherited from the parent layout: the existing routes all
 * state it individually and so must these.
 *
 * Spread into the main router's children, the arrangement `src/perfume` used
 * until that store was removed on 2026-12-30: the section owns its routes and
 * the platform's router file carries one import and one spread.
 */
import type { RouteRecordRaw } from 'vue-router'

export const bigBrightDayRoutes: RouteRecordRaw[] = [
  {
    path: 'bbd/events',
    name: 'bbd-events',
    component: () => import('@/bigbrightday/views/Events.vue'),
    meta: { requiresAuth: true, title: 'Big Bright Day Events' },
  },
  {
    // BEFORE the `:id` route, or "new" is read as an id and the editor opens
    // asking the API for an event called "new".
    path: 'bbd/events/new',
    name: 'bbd-event-new',
    component: () => import('@/bigbrightday/views/EventEdit.vue'),
    meta: { requiresAuth: true, title: 'New Event' },
  },
  {
    path: 'bbd/events/:id',
    name: 'bbd-event-edit',
    component: () => import('@/bigbrightday/views/EventEdit.vue'),
    meta: { requiresAuth: true, title: 'Edit Event' },
  },
  {
    path: 'bbd/events/:id/announce',
    name: 'bbd-announce',
    component: () => import('@/bigbrightday/views/Announce.vue'),
    meta: { requiresAuth: true, title: 'Announce Event' },
  },
  {
    path: 'bbd/subscribers',
    name: 'bbd-subscribers',
    component: () => import('@/bigbrightday/views/Subscribers.vue'),
    meta: { requiresAuth: true, title: 'Event Subscribers' },
  },
  {
    path: 'bbd/enquiries',
    name: 'bbd-enquiries',
    component: () => import('@/bigbrightday/views/Enquiries.vue'),
    meta: { requiresAuth: true, title: 'Event Enquiries' },
  },
]
