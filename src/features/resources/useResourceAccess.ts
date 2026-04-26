import { useEffect, useMemo, useState } from 'react'
import { useAdminRuntime } from '@/features/admin/admin-runtime'
import { setTrpcScopeOverride } from '@/lib/trpcClient'

interface RootScope {
  accountId: string
  userId: string
}

const RESOURCE_SCOPE_STORAGE_KEY = 'openviking.resources.scope.v1'

function loadStoredScope(): RootScope | null {
  if (typeof window === 'undefined') {
    return null
  }

  const raw = window.sessionStorage.getItem(RESOURCE_SCOPE_STORAGE_KEY)
  if (!raw) {
    return null
  }

  try {
    const parsed = JSON.parse(raw) as Partial<RootScope>
    if (typeof parsed.accountId !== 'string' || typeof parsed.userId !== 'string') {
      return null
    }

    if (!parsed.accountId || !parsed.userId) {
      return null
    }

    return {
      accountId: parsed.accountId,
      userId: parsed.userId,
    }
  } catch {
    return null
  }
}

function saveStoredScope(scope: RootScope | null) {
  if (typeof window === 'undefined') {
    return
  }

  if (!scope) {
    window.sessionStorage.removeItem(RESOURCE_SCOPE_STORAGE_KEY)
    return
  }

  window.sessionStorage.setItem(RESOURCE_SCOPE_STORAGE_KEY, JSON.stringify(scope))
}

export function useResourceAccess() {
  const { session } = useAdminRuntime()
  const isRootSession = session?.role === 'root'
  const [rootScopeDraft, setRootScopeDraft] = useState<RootScope>(() => {
    const scope = loadStoredScope()
    return {
      accountId: scope?.accountId ?? '',
      userId: scope?.userId ?? '',
    }
  })
  const [rootScope, setRootScope] = useState<RootScope | null>(() => loadStoredScope())

  useEffect(() => {
    if (!session || session.role !== 'root') {
      setTrpcScopeOverride(null)
      return
    }

    setTrpcScopeOverride(rootScope)
  }, [rootScope, session])

  useEffect(() => {
    return () => {
      setTrpcScopeOverride(null)
    }
  }, [])

  const canAccessResources = useMemo(
    () => Boolean(session && (!isRootSession || (rootScope?.accountId && rootScope?.userId))),
    [isRootSession, rootScope?.accountId, rootScope?.userId, session],
  )

  const applyRootScope = () => {
    const accountId = rootScopeDraft.accountId.trim()
    const userId = rootScopeDraft.userId.trim()
    if (!accountId || !userId) {
      return null
    }

    const scope = { accountId, userId }
    setRootScope(scope)
    saveStoredScope(scope)
    return scope
  }

  const clearRootScope = () => {
    setRootScope(null)
    saveStoredScope(null)
    setTrpcScopeOverride(null)
  }

  return {
    session,
    isRootSession,
    canAccessResources,
    rootScope,
    rootScopeDraft,
    setRootScopeDraft,
    applyRootScope,
    clearRootScope,
  }
}
