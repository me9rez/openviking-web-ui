import axios from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  OpenVikingAdminApiError,
  createOpenVikingAdminClient,
} from './openvikingAdminClient'

vi.mock('axios', () => {
  return {
    default: {
      create: vi.fn(),
      isAxiosError: vi.fn(),
    },
  }
})

describe('openvikingAdminClient', () => {
  const requestMock = vi.fn()
  const axiosMock = axios as unknown as {
    create: ReturnType<typeof vi.fn>
    isAxiosError: ReturnType<typeof vi.fn>
  }

  beforeEach(() => {
    requestMock.mockReset()
    axiosMock.create.mockReset()
    axiosMock.isAxiosError.mockReset()
    axiosMock.create.mockReturnValue({
      request: requestMock,
    })
    axiosMock.isAxiosError.mockImplementation((error: unknown) => {
      return Boolean((error as { isAxiosError?: boolean })?.isAxiosError)
    })
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('calls listAccounts with axios instance and X-API-Key header', async () => {
    requestMock.mockResolvedValue({
      status: 200,
      data: { status: 'ok', result: [] },
    })

    const client = createOpenVikingAdminClient({
      baseUrl: 'http://localhost:1933',
      apiKey: 'root-key',
    })

    await client.listAccounts()

    expect(axiosMock.create).toHaveBeenCalledWith(
      expect.objectContaining({
        baseURL: 'http://localhost:1933',
        headers: expect.objectContaining({
          'X-API-Key': 'root-key',
        }),
      }),
    )
    expect(requestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/api/v1/admin/accounts',
        method: 'GET',
      }),
    )
  })

  it('throws typed error on axios error response', async () => {
    requestMock.mockRejectedValue({
      isAxiosError: true,
      message: 'Request failed with status code 403',
      response: {
        status: 403,
        data: { detail: 'forbidden' },
      },
    })

    const client = createOpenVikingAdminClient({
      baseUrl: 'http://localhost:1933',
      apiKey: 'admin-key',
    })

    let capturedError: unknown
    try {
      await client.listAccounts()
    } catch (error) {
      capturedError = error
    }

    expect(capturedError).toBeInstanceOf(OpenVikingAdminApiError)
    expect(capturedError).toMatchObject({
      status: 403,
      message: expect.stringContaining('forbidden'),
    })
  })

  it('posts createAccount payload', async () => {
    requestMock.mockResolvedValue({
      status: 200,
      data: {
        status: 'ok',
        result: {
          account_id: 'acme',
          admin_user_id: 'alice',
          user_key: 'k',
          isolate_user_scope_by_agent: true,
          isolate_agent_scope_by_user: false,
        },
      },
    })

    const client = createOpenVikingAdminClient({
      baseUrl: 'http://localhost:1933/',
      apiKey: 'root-key',
    })

    await client.createAccount({
      accountId: 'acme',
      adminUserId: 'alice',
      isolateUserScopeByAgent: true,
      isolateAgentScopeByUser: false,
    })

    expect(axiosMock.create).toHaveBeenCalledWith(
      expect.objectContaining({
        baseURL: 'http://localhost:1933',
      }),
    )
    expect(requestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/api/v1/admin/accounts',
        method: 'POST',
        data: {
          account_id: 'acme',
          admin_user_id: 'alice',
          isolate_user_scope_by_agent: true,
          isolate_agent_scope_by_user: false,
        },
      }),
    )
  })

  it('parses plain health response', async () => {
    requestMock.mockResolvedValue({
      status: 200,
      data: {
        status: 'ok',
        healthy: true,
        version: '0.1.x',
      },
    })

    const client = createOpenVikingAdminClient({
      baseUrl: 'http://localhost:1933',
      apiKey: 'root-key',
    })

    await expect(client.health()).resolves.toEqual({
      status: 'ok',
      healthy: true,
      version: '0.1.x',
    })
    expect(requestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/health',
        method: 'GET',
      }),
    )
  })

  it('posts waitProcessed with timeout payload', async () => {
    requestMock.mockResolvedValue({
      status: 200,
      data: {
        status: 'ok',
        result: {
          Embedding: {
            processed: 10,
            requeue_count: 0,
            error_count: 0,
            errors: [],
          },
        },
      },
    })

    const client = createOpenVikingAdminClient({
      baseUrl: 'http://localhost:1933',
      apiKey: 'root-key',
    })

    await client.waitProcessed(60)

    expect(requestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/api/v1/system/wait',
        method: 'POST',
        data: { timeout: 60 },
      }),
    )
  })
})
