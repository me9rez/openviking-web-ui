// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const keyStore: Record<string, Record<string, string>> = {}
  return {
    listAccountsQuery: vi.fn(),
    listUsersQuery: vi.fn(),
    listUserCredentialsQuery: vi.fn(),
    createAccountMutate: vi.fn(),
    registerUserMutate: vi.fn(),
    setRoleMutate: vi.fn(),
    regenerateKeyMutate: vi.fn(),
    removeUserMutate: vi.fn(),
    useAdminRuntime: vi.fn(() => ({
      session: {
        role: 'root' as const,
        apiKey: 'root-key',
        accountId: '',
        userId: 'sys_root',
      },
    })),
    getStoredUserKeysByAccount: vi.fn((accountId: string) => keyStore[accountId] ?? {}),
    setStoredUserKey: vi.fn((accountId: string, userId: string, userKey: string) => {
      if (!keyStore[accountId]) {
        keyStore[accountId] = {}
      }
      keyStore[accountId][userId] = userKey
    }),
  }
})

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => () => ({}),
  Navigate: ({ to }: { to: string }) => <div>{`Navigate:${to}`}</div>,
}))

vi.mock('@/features/admin/admin-runtime', () => ({
  useAdminRuntime: () => mocks.useAdminRuntime(),
}))

vi.mock('@/lib/adminUserKeys', () => ({
  getStoredUserKeysByAccount: (accountId: string) => mocks.getStoredUserKeysByAccount(accountId),
  setStoredUserKey: (accountId: string, userId: string, userKey: string) =>
    mocks.setStoredUserKey(accountId, userId, userKey),
}))

vi.mock('@/lib/trpcClient', () => ({
  trpc: {
    admin: {
      listAccounts: { query: mocks.listAccountsQuery },
      listUsers: { query: mocks.listUsersQuery },
      listUserCredentials: { query: mocks.listUserCredentialsQuery },
      createAccount: { mutate: mocks.createAccountMutate },
      registerUser: { mutate: mocks.registerUserMutate },
      setRole: { mutate: mocks.setRoleMutate },
      regenerateKey: { mutate: mocks.regenerateKeyMutate },
      removeUser: { mutate: mocks.removeUserMutate },
    },
  },
  getErrorText: () => 'error',
}))

import { AdminPermissionsPage } from '@/features/admin/AdminPermissionsPage'
import { AdminAccountsRedirect, AdminAccountUsersRedirect } from '@/features/admin/AdminRouteRedirects'
import { useTenantUserStore } from '@/features/admin/tenantUserStore'

beforeAll(() => {
  class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  vi.stubGlobal('ResizeObserver', ResizeObserverMock)
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
})

afterEach(() => {
  cleanup()
})

beforeEach(() => {
  vi.clearAllMocks()
  useTenantUserStore.getState().clear()
  window.sessionStorage.removeItem('openviking.root.tenant-selection.v1')
  mocks.listAccountsQuery.mockResolvedValue([
    { account_id: 'acme', created_at: '2023-10-12', user_count: 4 },
  ])
  mocks.listUsersQuery.mockResolvedValue([
    { user_id: 'alice', role: 'admin' as const },
    { user_id: 'bob', role: 'user' as const },
  ])
  mocks.listUserCredentialsQuery.mockResolvedValue([
    {
      account_id: 'acme',
      user_id: 'alice',
      role: 'admin',
      user_key: 'ak_live_alice_key_1234',
      has_key: true,
      updated_at: '2023-11-24',
    },
  ])
  mocks.registerUserMutate.mockResolvedValue({
    account_id: 'acme',
    user_id: 'charlie',
    user_key: 'ak_live_charlie',
  })
  mocks.createAccountMutate.mockResolvedValue({
    account_id: 'new-acme',
    admin_user_id: 'owner',
    user_key: 'ak_live_owner',
    isolate_user_scope_by_agent: true,
    isolate_agent_scope_by_user: false,
  })
  mocks.setRoleMutate.mockResolvedValue({})
  mocks.regenerateKeyMutate.mockResolvedValue({ user_key: 'ak_live_reset' })
  mocks.removeUserMutate.mockResolvedValue({})
})

describe('admin permissions route behaviors', () => {
  it('redirects old admin accounts paths to /admin', () => {
    render(<AdminAccountsRedirect />)
    expect(screen.getAllByText('Navigate:/admin').length).toBeGreaterThan(0)
  })

  it('redirects old admin users path to /admin', () => {
    render(<AdminAccountUsersRedirect />)
    expect(screen.getAllByText('Navigate:/admin').length).toBeGreaterThan(0)
  })

  it('adds user with account_id field in modal', async () => {
    render(<AdminPermissionsPage />)

    await waitFor(() => {
      expect(mocks.listAccountsQuery).toHaveBeenCalledTimes(1)
    })
    await waitFor(() => {
      expect(mocks.listUsersQuery).toHaveBeenCalledWith({ accountId: 'acme' })
    })
    expect(await screen.findByText('ak_l********1234')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '新增用户' }))
    const dialog = await screen.findByRole('dialog')
    const accountInput = within(dialog).getByLabelText('ACCOUNT ID')
    fireEvent.change(accountInput, { target: { value: 'acme' } })
    fireEvent.change(within(dialog).getByPlaceholderText('例如：charlie'), { target: { value: 'charlie' } })
    fireEvent.click(within(dialog).getByRole('button', { name: '确定新增' }))

    await waitFor(() => {
      expect(mocks.registerUserMutate).toHaveBeenCalledWith({
        accountId: 'acme',
        userId: 'charlie',
        role: 'user',
      })
    })
  }, 15000)

  it('does not show last active column', async () => {
    render(<AdminPermissionsPage />)
    await waitFor(() => {
      expect(mocks.listAccountsQuery).toHaveBeenCalledTimes(1)
    })
    expect(screen.queryByText('最后活跃')).toBeNull()
  })

  it('shows role edit action as 修改角色', async () => {
    render(<AdminPermissionsPage />)
    const roleActions = await screen.findAllByText('修改角色')
    expect(roleActions.length).toBeGreaterThan(0)
  }, 15000)

  it('opens create workspace modal with isolation options', async () => {
    render(<AdminPermissionsPage />)
    const createAccountButton = await screen.findByRole('button', { name: '新增工作区' })
    fireEvent.click(createAccountButton)

    const accountInput = await screen.findByPlaceholderText('例如：acme')
    const adminInput = await screen.findByPlaceholderText('例如：alice')
    expect(accountInput).toBeTruthy()
    expect(adminInput).toBeTruthy()
    expect(screen.getAllByRole('switch').length).toBe(2)
  })
})
