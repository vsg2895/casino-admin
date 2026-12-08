import client from './client'
import type { ApiResponse } from '@shared/types/api'
import type {
  OperatorSetting,
  UpdateOperatorSettingPayload,
} from '@shared/types/operatorSetting'

// The parent brand. Note the absence of a site id in both paths: there is
// exactly one operator row for every site, and the backend materialises it with
// defaults on first access, so `get` never 404s.
//
// A site's own override of the operated-by line is not here — it is a field on
// the site, saved through updateSite().

export function getOperator(): Promise<ApiResponse<OperatorSetting>> {
  return client.get<ApiResponse<OperatorSetting>>('/admin/operator').then((r) => r.data)
}

export function updateOperator(
  payload: UpdateOperatorSettingPayload,
): Promise<ApiResponse<OperatorSetting>> {
  return client.put<ApiResponse<OperatorSetting>>('/admin/operator', payload).then((r) => r.data)
}
