import client from './client'
import type { ApiResponse } from '@shared/types/api'
import type { SimplePaginatedResponse } from '@shared/types/pagination'
import type { ScheduleAudience, ScheduleProvider } from '@shared/types/emailSchedule'
import type {
  ScheduleHistorySchedule,
  ScheduleSendHistory,
  ScheduleSendStatus,
} from '@shared/types/scheduleSendHistory'

/** Email History → Schedules. Every filter is optional and ignored when unknown. */
export interface ScheduleHistoryFilters {
  page?: number
  per_page?: number
  schedule_id?: number
  site_id?: number
  audience?: ScheduleAudience
  provider?: ScheduleProvider
  status?: ScheduleSendStatus
  /**
   * Inclusive bounds on when the send happened, read in `tz`.
   *
   * `YYYY-MM-DD` for a whole day, or `YYYY-MM-DDTHH:mm` for a whole minute —
   * what the screen's `datetime-local` pickers produce. A time is worth having
   * because a daily campaign's runs are minutes apart, and `from = to = the
   * same minute` is a valid one-run window.
   */
  from?: string
  to?: string
  /**
   * The operator's IANA zone, so their 23:15 is the one that gets filtered.
   * Set from the browser, and the same zone the Sent column renders in.
   */
  tz?: string
  /** Email prefix. */
  search?: string
  /**
   * The recipient's tags — ANY of them, never all. Omitted when nothing is
   * picked, so an unfiltered listing issues the query it always did.
   */
  tag_ids?: number[]
  /**
   * Also include the rows whose recipient carries no tag — a selection of its
   * own, OR'd with `tag_ids`. Newsletter rows count as untagged: subscribers
   * are not taggable at all.
   */
  untagged?: boolean
}

export function listScheduleHistory(
  params?: ScheduleHistoryFilters,
): Promise<SimplePaginatedResponse<ScheduleSendHistory>> {
  return client
    .get<SimplePaginatedResponse<ScheduleSendHistory>>('/admin/schedule-history', { params })
    .then((r) => r.data)
}

/** Dedicated COUNT with the same filters, so the badge and pager never ride on the listing. */
export function countScheduleHistory(params?: Omit<ScheduleHistoryFilters, 'page' | 'per_page'>): Promise<number> {
  return client.get<{ total: number }>('/admin/schedule-history/count', { params }).then((r) => r.data.total)
}

/** The schedules that appear in the history — deleted ones included, by name. */
export function listScheduleHistorySchedules(): Promise<ScheduleHistorySchedule[]> {
  return client
    .get<ApiResponse<ScheduleHistorySchedule[]>>('/admin/schedule-history/schedules')
    .then((r) => r.data.data)
}

export function deleteScheduleHistory(id: number): Promise<void> {
  return client.delete(`/admin/schedule-history/${id}`).then(() => undefined)
}
