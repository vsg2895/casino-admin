import { ref } from 'vue'
import { defineStore } from 'pinia'
import * as sitesApi from '@/api/sites'
import type { Site } from '@shared/types/site'

export const useSitesStore = defineStore('sites', () => {
  const sites = ref<Site[]>([])
  const loading = ref(false)
  let fetched = false
  /*
   * The request currently in flight, if there is one.
   *
   * `fetched` is only set once a response has ARRIVED, so two callers that ask
   * in the same tick both find it false and both issue the request. That is not
   * hypothetical: the Casino edit screen asks, and so does the
   * SitesAttachmentTable it renders, which is one duplicate `GET /sites` every
   * time that form is opened.
   *
   * Sharing the promise makes the second caller await the first one's answer
   * instead of asking again. It is cleared when the request settles, so a
   * failure is still followed by a real retry rather than by a resolved
   * promise that never loaded anything.
   */
  let inFlight: Promise<void> | null = null
  /*
   * Which request is the current one. `force` deliberately bypasses the guard
   * above and starts a second request while the first is still open — and
   * without this counter the FIRST to settle would null `inFlight` (dropping
   * the reference to the second) and clear `loading` while the second is still
   * running. Only the newest request is allowed to clear shared state.
   */
  let generation = 0

  async function fetchSites(force = false): Promise<void> {
    if (fetched && !force) return
    if (inFlight !== null && !force) return inFlight

    const mine = ++generation
    loading.value = true

    const request = (async (): Promise<void> => {
      try {
        const response = await sitesApi.listSites()
        sites.value = response.data
        fetched = true
      } finally {
        if (mine === generation) {
          inFlight = null
          loading.value = false
        }
      }
    })()

    inFlight = request

    return request
  }

  function upsert(site: Site): void {
    const idx = sites.value.findIndex((s) => s.id === site.id)
    if (idx !== -1) {
      sites.value[idx] = site
    } else {
      sites.value.unshift(site)
    }
  }

  function remove(id: number): void {
    sites.value = sites.value.filter((s) => s.id !== id)
  }

  function invalidate(): void {
    fetched = false
  }

  return { sites, loading, fetchSites, upsert, remove, invalidate }
})
