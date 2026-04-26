// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  lsQuery: vi.fn(),
  addFromUploadMutate: vi.fn(),
  navigate: vi.fn(),
  resourceAccess: {
    session: {
      role: 'account_admin' as const,
      apiKey: 'test-key',
      accountId: 'test-account',
      userId: 'test-user',
    },
    isRootSession: false,
    canAccessResources: true,
    rootScope: null,
    rootScopeDraft: { accountId: '', userId: '' },
    setRootScopeDraft: vi.fn(),
    applyRootScope: vi.fn(),
    clearRootScope: vi.fn(),
  },
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => () => ({}),
  Navigate: ({ to }: { to: string }) => <div>{`Navigate:${to}`}</div>,
  useNavigate: () => mocks.navigate,
}))

vi.mock('@/features/resources/useResourceAccess', () => ({
  useResourceAccess: () => mocks.resourceAccess,
}))

vi.mock('antd', async () => {
  const actual = await vi.importActual<typeof import('antd')>('antd')
  return {
    ...actual,
    Upload: {
      ...actual.Upload,
      Dragger: ({
        onChange,
        children,
      }: {
        onChange?: (info: { fileList: Array<Record<string, unknown>> }) => void
        children: ReactNode
      }) => (
        <div>
          <button
            type="button"
            onClick={() =>
              onChange?.({
                fileList: [
                  {
                    uid: 'file-1',
                    name: 'mock.txt',
                    originFileObj: new File(['hello'], 'mock.txt', { type: 'text/plain' }),
                  },
                ],
              })
            }
          >
            选择测试文件
          </button>
          {children}
        </div>
      ),
    },
  }
})

vi.mock('@/lib/trpcClient', () => ({
  trpc: {
    resources: {
      ls: { query: mocks.lsQuery },
      addFromUpload: { mutate: mocks.addFromUploadMutate },
    },
  },
  getErrorText: (error: unknown, fallback: string) => {
    if (error instanceof Error) {
      return error.message
    }
    return fallback
  },
}))

import { KnowledgeBasePage } from '@/features/resources/KnowledgeBasePage'
import { ResourcesRedirect } from '@/features/resources/ResourcesRedirect'
import { UploadPage } from '@/features/resources/UploadPage'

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
  mocks.lsQuery.mockImplementation(async ({ uri }: { uri: string }) => {
    if (uri === 'viking://resources/') {
      return [
        { name: '产品文档', uri: 'viking://resources/product/', isDir: true, size: 0 },
        { name: '介绍.md', uri: 'viking://resources/intro.md', isDir: false, size: 12 },
      ]
    }

    return []
  })
  mocks.addFromUploadMutate.mockResolvedValue({ root_uri: 'viking://resources/mock.txt' })
  mocks.resourceAccess.canAccessResources = true
  mocks.resourceAccess.session = {
    role: 'account_admin',
    apiKey: 'test-key',
    accountId: 'test-account',
    userId: 'test-user',
  }
})

describe('new knowledge and upload routes', () => {
  it('redirects /resources to /knowledge-base', () => {
    render(<ResourcesRedirect />)
    expect(screen.getByText('Navigate:/knowledge-base')).toBeTruthy()
  })

  it('loads files in knowledge base table', async () => {
    render(<KnowledgeBasePage />)

    await waitFor(() => {
      expect(mocks.lsQuery).toHaveBeenCalledWith(
        expect.objectContaining({ uri: 'viking://resources/', recursive: false, simple: false }),
      )
    })

    expect(await screen.findByText('介绍.md')).toBeTruthy()
  })

  it('maps auto import to wait when uploading', async () => {
    render(<UploadPage />)

    fireEvent.click(await screen.findByRole('button', { name: '选择测试文件' }))
    fireEvent.click(screen.getByRole('button', { name: '上传并导入' }))

    await waitFor(() => {
      expect(mocks.addFromUploadMutate).toHaveBeenCalledWith(
        expect.objectContaining({
          fileName: 'mock.txt',
          to: 'viking://resources/',
          wait: true,
        }),
      )
    })
  })
})
