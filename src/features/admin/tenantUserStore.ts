import { create } from 'zustand'
import { trpc } from '@/lib/trpcClient'

export interface AccountSummary {
  account_id: string
  created_at?: string
  user_count?: number
}

export interface AccountUser {
  user_id: string
  role: 'admin' | 'user' | 'root'
}

export interface UserCredentialRow {
  account_id: string
  user_id: string
  role: 'root' | 'admin' | 'user'
  user_key: string
  has_key: boolean
  updated_at: string
}

interface StoredTenantSelection {
  accountId: string
  userId: string
}

interface TenantUserState {
  accounts: AccountSummary[]
  usersByAccount: Record<string, AccountUser[]>
  credentials: UserCredentialRow[]
  selectedAccountId: string
  selectedUserId: string
  hydrated: boolean
  loading: boolean
  error: string
  hydrate: () => Promise<void>
  setSelectedAccount: (accountId: string) => void
  selectTenantUser: (accountId: string, userId: string) => void
  clear: () => void
}

const TENANT_SELECTION_STORAGE_KEY = 'openviking.root.tenant-selection.v1'

function isBrowser() {
  return typeof window !== 'undefined' && typeof window.sessionStorage !== 'undefined'
}

function readStoredSelection(): StoredTenantSelection | null {
  if (!isBrowser()) {
    return null
  }

  const raw = window.sessionStorage.getItem(TENANT_SELECTION_STORAGE_KEY)
  if (!raw) {
    return null
  }

  try {
    const parsed = JSON.parse(raw) as Partial<StoredTenantSelection>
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

function saveStoredSelection(selection: StoredTenantSelection | null) {
  if (!isBrowser()) {
    return
  }

  if (!selection) {
    window.sessionStorage.removeItem(TENANT_SELECTION_STORAGE_KEY)
    return
  }

  window.sessionStorage.setItem(TENANT_SELECTION_STORAGE_KEY, JSON.stringify(selection))
}

function pickDefaultSelection(usersByAccount: Record<string, AccountUser[]>) {
  const accountIds = Object.keys(usersByAccount)
  for (const accountId of accountIds) {
    const users = usersByAccount[accountId] ?? []
    const firstUser = users[0]
    if (firstUser) {
      return {
        accountId,
        userId: firstUser.user_id,
      }
    }
  }

  return {
    accountId: '',
    userId: '',
  }
}

function hasUser(usersByAccount: Record<string, AccountUser[]>, accountId: string, userId: string) {
  return (usersByAccount[accountId] ?? []).some((item) => item.user_id === userId)
}

export const useTenantUserStore = create<TenantUserState>((set, get) => ({
  accounts: [],
  usersByAccount: {},
  credentials: [],
  selectedAccountId: '',
  selectedUserId: '',
  hydrated: false,
  loading: false,
  error: '',

  hydrate: async () => {
    if (get().loading) {
      return
    }

    set({ loading: true, error: '' })

    try {
      const accounts = (await trpc.admin.listAccounts.query()) as AccountSummary[]
      const usersEntries = await Promise.all(
        accounts.map(async (account) => {
          const users = (await trpc.admin.listUsers.query({
            accountId: account.account_id,
          })) as AccountUser[]
          return [account.account_id, users] as const
        }),
      )
      const usersByAccount: Record<string, AccountUser[]> = Object.fromEntries(usersEntries)
      const credentials = (await trpc.admin.listUserCredentials.query()) as UserCredentialRow[]

      const stored = readStoredSelection()
      const hasStored =
        stored && hasUser(usersByAccount, stored.accountId, stored.userId)
      const fallback = pickDefaultSelection(usersByAccount)
      const nextSelection = hasStored
        ? { accountId: stored.accountId, userId: stored.userId }
        : fallback

      set({
        accounts,
        usersByAccount,
        credentials,
        selectedAccountId: nextSelection.accountId,
        selectedUserId: nextSelection.userId,
        hydrated: true,
        loading: false,
      })
      saveStoredSelection(
        nextSelection.accountId && nextSelection.userId ? nextSelection : null,
      )
    } catch (error) {
      const text = error instanceof Error ? error.message : '加载租户用户失败'
      set({
        loading: false,
        hydrated: true,
        error: text,
      })
    }
  },

  setSelectedAccount: (accountId: string) => {
    const usersByAccount = get().usersByAccount
    const users = usersByAccount[accountId] ?? []
    const currentUserId = get().selectedUserId
    const nextUserId = users.some((item) => item.user_id === currentUserId)
      ? currentUserId
      : (users[0]?.user_id ?? '')

    set({
      selectedAccountId: accountId,
      selectedUserId: nextUserId,
    })
    saveStoredSelection(
      accountId && nextUserId
        ? {
            accountId,
            userId: nextUserId,
          }
        : null,
    )
  },

  selectTenantUser: (accountId: string, userId: string) => {
    if (!hasUser(get().usersByAccount, accountId, userId)) {
      return
    }

    set({
      selectedAccountId: accountId,
      selectedUserId: userId,
    })
    saveStoredSelection({
      accountId,
      userId,
    })
  },

  clear: () => {
    set({
      accounts: [],
      usersByAccount: {},
      credentials: [],
      selectedAccountId: '',
      selectedUserId: '',
      hydrated: false,
      loading: false,
      error: '',
    })
    saveStoredSelection(null)
  },
}))
