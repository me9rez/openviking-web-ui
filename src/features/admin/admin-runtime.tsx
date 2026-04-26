import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import {
  clearAdminSession,
  loadAdminSession,
  saveAdminSession,
  type AuthSession,
} from '@/lib/adminSession'

interface AdminRuntimeContextValue {
  session: AuthSession | null
  setSession: (next: AuthSession) => void
  clearSession: () => void
}

const AdminRuntimeContext = createContext<AdminRuntimeContextValue | null>(null)

export function AdminRuntimeProvider({ children }: { children: ReactNode }) {
  const [session, setSessionState] = useState<AuthSession | null>(() => loadAdminSession())

  const value = useMemo<AdminRuntimeContextValue>(
    () => ({
      session,
      setSession: (next) => {
        saveAdminSession(next)
        setSessionState(next)
      },
      clearSession: () => {
        clearAdminSession()
        setSessionState(null)
      },
    }),
    [session],
  )

  return <AdminRuntimeContext.Provider value={value}>{children}</AdminRuntimeContext.Provider>
}

export function useAdminRuntime() {
  const context = useContext(AdminRuntimeContext)
  if (!context) {
    throw new Error('useAdminRuntime must be used inside AdminRuntimeProvider')
  }

  return {
    ...context,
  }
}
