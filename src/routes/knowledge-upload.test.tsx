// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  lsQuery: vi.fn(),
  addFromUploadMutate: vi.fn(),
  mkdirMutate: vi.fn(),
  readQuery: vi.fn(),
  downloadQuery: vi.fn(),
  mvMutate: vi.fn(),
  rmMutate: vi.fn(),
  navigate: vi.fn(),
  modalConfirm: vi.fn(),
  resourceAccess: {
    session: {
      role: 'account_admin' as const,
      apiKey: 'test-key',
      accountId: 'test-account',
      userId: 'test-user',
    } as { role: 'root' | 'account_admin' | 'user'; apiKey: string; accountId: string; userId: string } | null,
    isRootSession: false,
    canAccessResources: true,
    selectedAccountId: '',
    selectedUserId: '',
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
  const modalConfirm = (config: { content?: ReactNode; onOk?: () => unknown | Promise<unknown> }) => {
    const content = config.content as { props?: { onChange?: (event: { target: { value: string } }) => void } }
    content?.props?.onChange?.({ target: { value: 'new-folder' } })
    return Promise.resolve(config.onOk?.())
  }
  mocks.modalConfirm.mockImplementation(modalConfirm)
  const ModalWithConfirm = Object.assign(actual.Modal, {
    confirm: (...args: Parameters<typeof modalConfirm>) => mocks.modalConfirm(...args),
  })
  return {
    ...actual,
    Modal: ModalWithConfirm,
    Upload: {
      ...actual.Upload,
      Dragger: ({
        onChange,
        showUploadList,
        children,
      }: {
        onChange?: (info: { fileList: Array<Record<string, unknown>> }) => void
        showUploadList?: boolean
        children: ReactNode
      }) => (
        <div>
          {showUploadList !== false ? <div data-testid="default-upload-list">default-upload-list</div> : null}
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
      read: { query: mocks.readQuery },
      download: { query: mocks.downloadQuery },
      addFromUpload: { mutate: mocks.addFromUploadMutate },
      mkdir: { mutate: mocks.mkdirMutate },
      mv: { mutate: mocks.mvMutate },
      rm: { mutate: mocks.rmMutate },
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

  if (!URL.createObjectURL) {
    Object.defineProperty(URL, 'createObjectURL', {
      writable: true,
      value: vi.fn(() => 'blob:mock-url'),
    })
  }

  if (!URL.revokeObjectURL) {
    Object.defineProperty(URL, 'revokeObjectURL', {
      writable: true,
      value: vi.fn(),
    })
  }
})

afterEach(() => {
  cleanup()
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.lsQuery.mockImplementation(async ({ uri }: { uri: string }) => {
    if (uri === 'viking://resources/') {
      return [
        { name: '产品文档', uri: 'viking://resources/product/', isDir: true, size: 0 },
        { name: '介绍.md', uri: 'viking://resources/intro.md', isDir: false, size: 12 },
        { name: 'diagram.png', uri: 'viking://resources/diagram.png', isDir: false, size: 42 },
      ]
    }

    return []
  })
  mocks.readQuery.mockResolvedValue('# Intro Markdown')
  mocks.downloadQuery.mockResolvedValue({
    dataBase64: 'ZmFrZQ==',
    contentType: 'image/png',
    fileName: 'diagram.png',
  })
  mocks.addFromUploadMutate.mockResolvedValue({ root_uri: 'viking://resources/mock.txt' })
  mocks.mkdirMutate.mockResolvedValue({ uri: 'viking://resources/new-folder/' })
  mocks.mvMutate.mockResolvedValue({ from: 'viking://resources/intro.md', to: 'viking://resources/intro-renamed.md' })
  mocks.rmMutate.mockResolvedValue({ uri: 'viking://resources/intro.md' })
  mocks.resourceAccess.canAccessResources = true
  mocks.resourceAccess.isRootSession = false
  mocks.resourceAccess.selectedAccountId = ''
  mocks.resourceAccess.selectedUserId = ''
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

  it('does not request resources for root session without selected tenant user', async () => {
    mocks.resourceAccess.session = {
      role: 'root',
      apiKey: 'root-key',
      accountId: '',
      userId: '',
    }
    mocks.resourceAccess.isRootSession = true
    mocks.resourceAccess.canAccessResources = false
    render(<KnowledgeBasePage />)

    await waitFor(() => {
      expect(mocks.lsQuery).not.toHaveBeenCalled()
    })
    expect(screen.queryByPlaceholderText('account_id')).toBeNull()
    expect(screen.queryByPlaceholderText('user_id')).toBeNull()
    expect(screen.queryByPlaceholderText('user_key')).toBeNull()
  })

  it('loads resources for root session when selected tenant user is present', async () => {
    mocks.resourceAccess.session = {
      role: 'root',
      apiKey: 'root-key',
      accountId: '',
      userId: '',
    }
    mocks.resourceAccess.isRootSession = true
    mocks.resourceAccess.canAccessResources = true
    mocks.resourceAccess.selectedAccountId = 'acme'
    mocks.resourceAccess.selectedUserId = 'alice'

    render(<KnowledgeBasePage />)

    await waitFor(() => {
      expect(mocks.lsQuery).toHaveBeenCalledWith(
        expect.objectContaining({ uri: 'viking://resources/', recursive: false, simple: false }),
      )
    })
    expect(screen.queryByText('ROOT 请先在顶部选择目标 account/user')).toBeNull()
  })

  it('re-fetches knowledge base list when root selected user changes', async () => {
    mocks.resourceAccess.session = {
      role: 'root',
      apiKey: 'root-key',
      accountId: '',
      userId: '',
    }
    mocks.resourceAccess.isRootSession = true
    mocks.resourceAccess.canAccessResources = true
    mocks.resourceAccess.selectedAccountId = 'acme'
    mocks.resourceAccess.selectedUserId = 'alice'

    const { rerender } = render(<KnowledgeBasePage />)

    await waitFor(() => {
      expect(mocks.lsQuery).toHaveBeenCalledTimes(1)
    })

    mocks.resourceAccess.selectedAccountId = 'acme'
    mocks.resourceAccess.selectedUserId = 'bob'
    rerender(<KnowledgeBasePage />)

    await waitFor(() => {
      expect(mocks.lsQuery).toHaveBeenCalledTimes(2)
    })
  })

  it('manually refreshes knowledge base list', async () => {
    render(<KnowledgeBasePage />)

    await waitFor(() => {
      expect(mocks.lsQuery).toHaveBeenCalledTimes(1)
    })

    fireEvent.click(screen.getByRole('button', { name: '刷新列表' }))

    await waitFor(() => {
      expect(mocks.lsQuery).toHaveBeenCalledTimes(2)
    })
  })

  it('creates folder via resources.mkdir', async () => {
    render(<KnowledgeBasePage />)

    fireEvent.click(screen.getByRole('button', { name: '新建文件夹' }))

    await waitFor(() => {
      expect(mocks.mkdirMutate).toHaveBeenCalledWith({ uri: 'viking://resources/new-folder/' })
    })
  })

  it('previews text file with resources.read', async () => {
    render(<KnowledgeBasePage />)

    const textRow = (await screen.findByText('介绍.md')).closest('tr') as HTMLElement
    fireEvent.click(within(textRow).getByRole('button', { name: /预\s*览/ }))

    await waitFor(() => {
      expect(mocks.readQuery).toHaveBeenCalledWith({
        uri: 'viking://resources/intro.md',
        level: 'read',
      })
    })
    expect(await screen.findByText('# Intro Markdown')).toBeTruthy()
  })

  it('previews non-text file with resources.download', async () => {
    render(<KnowledgeBasePage />)

    const imageRow = (await screen.findByText('diagram.png')).closest('tr') as HTMLElement
    fireEvent.click(within(imageRow).getByRole('button', { name: /预\s*览/ }))

    await waitFor(() => {
      expect(mocks.downloadQuery).toHaveBeenCalledWith({ uri: 'viking://resources/diagram.png' })
    })
    expect(await screen.findByAltText('diagram.png')).toBeTruthy()
  })

  it('renames file via resources.mv', async () => {
    mocks.modalConfirm.mockImplementationOnce(
      (config: { content?: ReactNode; onOk?: () => unknown | Promise<unknown> }) => {
        const content = config.content as { props?: { onChange?: (event: { target: { value: string } }) => void } }
        content?.props?.onChange?.({ target: { value: 'intro-renamed.md' } })
        return Promise.resolve(config.onOk?.())
      },
    )

    render(<KnowledgeBasePage />)

    const textRow = (await screen.findByText('介绍.md')).closest('tr') as HTMLElement
    fireEvent.click(within(textRow).getByRole('button', { name: '重命名' }))

    await waitFor(() => {
      expect(mocks.mvMutate).toHaveBeenCalledWith({
        fromUri: 'viking://resources/intro.md',
        toUri: 'viking://resources/intro-renamed.md',
      })
    })
  })

  it('deletes file via resources.rm', async () => {
    render(<KnowledgeBasePage />)

    const textRow = (await screen.findByText('介绍.md')).closest('tr') as HTMLElement
    fireEvent.click(within(textRow).getByRole('button', { name: /删\s*除/ }))

    await waitFor(() => {
      expect(mocks.rmMutate).toHaveBeenCalledWith({
        uri: 'viking://resources/intro.md',
        recursive: false,
      })
    })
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

  it('hides default antd upload list and keeps custom status list', async () => {
    render(<UploadPage />)

    fireEvent.click(await screen.findByRole('button', { name: '选择测试文件' }))

    expect(screen.queryByTestId('default-upload-list')).toBeNull()
    expect(screen.getByText('mock.txt')).toBeTruthy()
    expect(screen.getByText('待上传')).toBeTruthy()
  })

  it('re-fetches upload directories when root selected user changes', async () => {
    mocks.resourceAccess.session = {
      role: 'root',
      apiKey: 'root-key',
      accountId: '',
      userId: '',
    }
    mocks.resourceAccess.isRootSession = true
    mocks.resourceAccess.canAccessResources = true
    mocks.resourceAccess.selectedAccountId = 'acme'
    mocks.resourceAccess.selectedUserId = 'alice'

    const { rerender } = render(<UploadPage />)

    await waitFor(() => {
      expect(mocks.lsQuery).toHaveBeenCalledTimes(1)
    })

    mocks.resourceAccess.selectedAccountId = 'acme'
    mocks.resourceAccess.selectedUserId = 'bob'
    rerender(<UploadPage />)

    await waitFor(() => {
      expect(mocks.lsQuery).toHaveBeenCalledTimes(2)
    })
  })

  it('shows upload directory refresh button', async () => {
    render(<UploadPage />)

    await waitFor(() => {
      expect(mocks.lsQuery).toHaveBeenCalledTimes(1)
    })

    await waitFor(() => {
      const refreshBtn = screen.getByRole('button', { name: /刷新目录/ }) as HTMLButtonElement
      expect(refreshBtn.disabled).toBe(false)
    })

    fireEvent.click(screen.getByRole('button', { name: /刷新目录/ }))
    expect(screen.getByRole('button', { name: /刷新目录/ })).toBeTruthy()
  })

  it('blocks root upload requests without selected tenant user', async () => {
    mocks.resourceAccess.session = {
      role: 'root',
      apiKey: 'root-key',
      accountId: '',
      userId: '',
    }
    mocks.resourceAccess.isRootSession = true
    mocks.resourceAccess.canAccessResources = false
    render(<UploadPage />)

    await waitFor(() => {
      expect(mocks.lsQuery).not.toHaveBeenCalled()
    })
    expect(screen.queryByPlaceholderText('account_id')).toBeNull()
    expect(screen.queryByPlaceholderText('user_id')).toBeNull()
    const uploadButton = screen.getByRole('button', { name: '上传并导入' }) as HTMLButtonElement
    expect(uploadButton.disabled).toBe(true)
  })
})
