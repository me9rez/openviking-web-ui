import { useMemo } from 'react'
import { useAdminRuntime } from '@/features/admin/admin-runtime'
import { useTenantUserStore } from '@/features/admin/tenantUserStore'

export function useResourceAccess() {
  const { session } = useAdminRuntime()
  const isRootSession = session?.role === 'root'
  const selectedAccountId = useTenantUserStore((state) => state.selectedAccountId)
  const selectedUserId = useTenantUserStore((state) => state.selectedUserId)
  const hasRootSelection = Boolean(selectedAccountId && selectedUserId)
  const canAccessResources = useMemo(
    () => Boolean(session && (!isRootSession || hasRootSelection)),
    [hasRootSelection, isRootSession, session],
  )

  return {
    session,
    isRootSession,
    canAccessResources,
    selectedAccountId,
    selectedUserId,
  }
}
