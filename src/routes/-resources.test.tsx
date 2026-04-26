// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  lsQuery: vi.fn(),
  readQuery: vi.fn(),
  addFromUrlMutate: vi.fn(),
  addFromUploadMutate: vi.fn(),
  waitMutate: vi.fn(),
  mvMutate: vi.fn(),
  rmMutate: vi.fn(),
  setTrpcScopeOverride: vi.fn(),
  clearSession: vi.fn(),
  runtime: {
    session: {
      role: 'account_admin' as 'root' | 'account_admin' | 'user',
      apiKey: 'test-key',
      accountId: 'test-account',
      userId: 'test-user',
    },
  },
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => () => ({}),
  Navigate: ({ to }: { to: string }) => <div>{`Navigate:${to}`}</div>,
}))

vi.mock('@/features/admin/admin-runtime', () => ({
  useAdminRuntime: () => ({
    session: mocks.runtime.session,
    clearSession: mocks.clearSession,
  }),
}))

vi.mock('@/lib/trpcClient', () => ({
  trpc: {
    resources: {
      ls: { query: mocks.lsQuery },
      read: { query: mocks.readQuery },
      addFromUrl: { mutate: mocks.addFromUrlMutate },
      addFromUpload: { mutate: mocks.addFromUploadMutate },
      wait: { mutate: mocks.waitMutate },
      mv: { mutate: mocks.mvMutate },
      rm: { mutate: mocks.rmMutate },
    },
  },
  setTrpcScopeOverride: mocks.setTrpcScopeOverride,
  getErrorText: (error: unknown, fallback: string) => {
    if (error instanceof Error) {
      return error.message
    }
    return fallback
  },
}))

import { ResourcesPage } from './resources'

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

beforeEach(() => {
  vi.clearAllMocks()
  mocks.runtime.session = {
    role: 'account_admin',
    apiKey: 'test-key',
    accountId: 'test-account',
    userId: 'test-user',
  }

  mocks.lsQuery.mockImplementation(async ({ uri }: { uri: string }) => {
    if (uri === 'viking://resources/') {
      return [
        { name: 'docs', uri: 'viking://resources/docs/', isDir: true, size: 0 },
        { name: 'readme.md', uri: 'viking://resources/readme.md', isDir: false, size: 11 },
      ]
    }

    if (uri === 'viking://resources/docs/') {
      return [{ name: 'guide.md', uri: 'viking://resources/docs/guide.md', isDir: false, size: 30 }]
    }

    return []
  })

  mocks.readQuery.mockResolvedValue('mock content')
  mocks.addFromUrlMutate.mockResolvedValue({ root_uri: 'viking://resources/new.md' })
  mocks.addFromUploadMutate.mockResolvedValue({ root_uri: 'viking://resources/new.md' })
  mocks.waitMutate.mockResolvedValue({ parser: { processed: 1, requeue_count: 0, error_count: 0, errors: [] } })
  mocks.mvMutate.mockResolvedValue({
    from: 'viking://resources/readme.md',
    to: 'viking://resources/docs/readme.md',
  })
  mocks.rmMutate.mockResolvedValue({ uri: 'viking://resources/readme.md' })
})

describe('ResourcesPage Tree behaviors', () => {
  it('requires root scope before tenant resource requests', async () => {
    mocks.runtime.session = {
      role: 'root',
      apiKey: 'root-key',
      accountId: '',
      userId: '',
    }

    render(<ResourcesPage />)

    expect(await screen.findByText('请先设置租户范围')).toBeTruthy()
    expect(mocks.lsQuery).not.toHaveBeenCalled()

    fireEvent.change(screen.getByPlaceholderText('account_id'), { target: { value: 'acme' } })
    fireEvent.change(screen.getByPlaceholderText('user_id'), { target: { value: 'alice' } })
    fireEvent.click(screen.getByRole('button', { name: '应用范围' }))

    await waitFor(() => {
      expect(mocks.setTrpcScopeOverride).toHaveBeenCalledWith({
        accountId: 'acme',
        userId: 'alice',
      })
    })
    await waitFor(() => {
      expect(mocks.lsQuery).toHaveBeenCalledWith(
        expect.objectContaining({ uri: 'viking://resources/', recursive: false, simple: false }),
      )
    })
  })

  it('loads root, navigates to directory, and auto reads L1', async () => {
    render(<ResourcesPage />)

    await waitFor(() => {
      expect(mocks.lsQuery).toHaveBeenCalledWith(
        expect.objectContaining({ uri: 'viking://resources/', recursive: false, simple: false }),
      )
    })

    const docsNode = (await screen.findAllByText('docs'))[0]
    fireEvent.click(docsNode)

    await waitFor(() => {
      expect(mocks.lsQuery).toHaveBeenCalledWith(
        expect.objectContaining({ uri: 'viking://resources/docs/', recursive: false, simple: false }),
      )
    })

    await waitFor(() => {
      expect(mocks.readQuery).toHaveBeenCalledWith({
        uri: 'viking://resources/docs/',
        level: 'overview',
      })
    })

    expect(screen.getByRole('tab', { name: 'L0 摘要' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'L1 概览' })).toBeTruthy()
    expect(screen.queryByRole('tab', { name: 'L2 正文' })).toBeNull()
    expect(screen.getAllByText('viking://resources/docs/').length).toBeGreaterThan(0)
  })

  it('selecting a file only shows L2 and auto reads content', async () => {
    render(<ResourcesPage />)

    const fileNode = (await screen.findAllByText('readme.md'))[0]
    fireEvent.click(fileNode)

    await waitFor(() => {
      expect(mocks.readQuery).toHaveBeenCalledWith({
        uri: 'viking://resources/readme.md',
        level: 'read',
      })
    })

    expect(screen.getByRole('tab', { name: 'L2 正文' })).toBeTruthy()
    expect(screen.queryByRole('tab', { name: 'L0 摘要' })).toBeNull()
    expect(screen.queryByRole('tab', { name: 'L1 概览' })).toBeNull()
  })

  it('switching directory tab to L0 triggers abstract read', async () => {
    render(<ResourcesPage />)

    const docsNode = (await screen.findAllByText('docs'))[0]
    fireEvent.click(docsNode)

    const abstractTab = await screen.findByRole('tab', { name: 'L0 摘要' })
    fireEvent.click(abstractTab)

    await waitFor(() => {
      expect(mocks.readQuery).toHaveBeenCalledWith({
        uri: 'viking://resources/docs/',
        level: 'abstract',
      })
    })

    expect(await screen.findByText('mock content')).toBeTruthy()
  })
})
