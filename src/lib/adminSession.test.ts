// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearAdminSession,
  loadAdminSession,
  saveAdminSession,
  type AuthSession,
} from './adminSession'

describe('adminSession', () => {
  let localStore: Record<string, string>
  let sessionStore: Record<string, string>

  const rootSample: AuthSession = {
    role: 'root',
    accountId: '',
    userId: '',
    apiKey: 'root-key',
  }

  const userSample: AuthSession = {
    role: 'user',
    accountId: 'acme',
    userId: 'bob',
    apiKey: 'user-key',
  }

  beforeEach(() => {
    localStore = {}
    sessionStore = {}
    Object.defineProperty(window, 'localStorage', {
      value: {
        getItem: (key: string) => localStore[key] ?? null,
        setItem: (key: string, value: string) => {
          localStore[key] = value
        },
        removeItem: (key: string) => {
          delete localStore[key]
        },
      },
      configurable: true,
    })

    Object.defineProperty(window, 'sessionStorage', {
      value: {
        getItem: (key: string) => sessionStore[key] ?? null,
        setItem: (key: string, value: string) => {
          sessionStore[key] = value
        },
        removeItem: (key: string) => {
          delete sessionStore[key]
        },
      },
      configurable: true,
    })
  })

  it('saves and loads root session from sessionStorage', () => {
    saveAdminSession(rootSample)

    expect(loadAdminSession()).toEqual(rootSample)
  })

  it('saves and loads non-root session from localStorage', () => {
    saveAdminSession(userSample)

    expect(loadAdminSession()).toEqual(userSample)
  })

  it('returns null when no stored value exists', () => {
    expect(loadAdminSession()).toBeNull()
  })

  it('clears session from storage', () => {
    saveAdminSession(rootSample)

    clearAdminSession()

    expect(loadAdminSession()).toBeNull()
  })

  it('returns null for malformed payload', () => {
    localStore['openviking.auth.session.user.v1'] = '{malformed'

    expect(loadAdminSession()).toBeNull()
  })
})
