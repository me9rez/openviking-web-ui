export type AuthRole = 'root' | 'account_admin' | 'user'

export interface AuthSession {
  role: AuthRole
  accountId: string
  userId: string
  apiKey: string
}

const ROOT_SESSION_STORAGE_KEY = 'openviking.auth.session.root.v1'
const USER_SESSION_STORAGE_KEY = 'openviking.auth.session.user.v1'

function isBrowser() {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
}

function isValidRole(value: unknown): value is AuthRole {
  return value === 'root' || value === 'account_admin' || value === 'user'
}

function isValidSession(input: unknown): input is AuthSession {
  if (!input || typeof input !== 'object') {
    return false
  }

  const record = input as Record<string, unknown>
  return (
    isValidRole(record.role) &&
    typeof record.accountId === 'string' &&
    typeof record.userId === 'string' &&
    typeof record.apiKey === 'string'
  )
}

export function saveAdminSession(session: AuthSession) {
  if (!isBrowser()) {
    return
  }

  if (session.role === 'root') {
    window.sessionStorage.setItem(ROOT_SESSION_STORAGE_KEY, JSON.stringify(session))
    window.localStorage.removeItem(USER_SESSION_STORAGE_KEY)
    return
  }

  window.localStorage.setItem(USER_SESSION_STORAGE_KEY, JSON.stringify(session))
  window.sessionStorage.removeItem(ROOT_SESSION_STORAGE_KEY)
}

function migrateLegacySession(parsed: Record<string, unknown>): AuthSession | null {
  const role = parsed.role
  if (role !== 'root' && role !== 'admin') {
    return null
  }

  const accountId = typeof parsed.accountId === 'string' ? parsed.accountId : ''
  const userId = typeof parsed.userId === 'string' ? parsed.userId : ''
  const apiKey = typeof parsed.apiKey === 'string' ? parsed.apiKey : ''

  return {
    role: role === 'root' ? 'root' : 'account_admin',
    accountId,
    userId,
    apiKey,
  }
}

function readSession(raw: string | null): AuthSession | null {
  if (!raw) {
    return null
  }

  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (isValidSession(parsed)) {
      return parsed
    }
    return migrateLegacySession(parsed)
  } catch {
    return null
  }
}

export function loadAdminSession(): AuthSession | null {
  if (!isBrowser()) {
    return null
  }

  const rootSession = readSession(window.sessionStorage.getItem(ROOT_SESSION_STORAGE_KEY))
  if (rootSession) {
    return rootSession
  }

  return readSession(window.localStorage.getItem(USER_SESSION_STORAGE_KEY))
}

export function clearAdminSession() {
  if (!isBrowser()) {
    return
  }

  window.localStorage.removeItem(USER_SESSION_STORAGE_KEY)
  window.sessionStorage.removeItem(ROOT_SESSION_STORAGE_KEY)
}
