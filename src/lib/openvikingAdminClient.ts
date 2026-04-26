import axios, { type AxiosInstance, type AxiosRequestConfig } from 'axios'

export interface AccountSummary {
  account_id: string
  created_at?: string
  user_count?: number
}

export type UserRole = 'admin' | 'user' | 'root'

export interface AccountUser {
  user_id: string
  role: UserRole
}

export interface CreateAccountInput {
  accountId: string
  adminUserId: string
  isolateUserScopeByAgent?: boolean
  isolateAgentScopeByUser?: boolean
}

export interface CreateAccountResult {
  account_id: string
  admin_user_id: string
  user_key: string
  isolate_user_scope_by_agent: boolean
  isolate_agent_scope_by_user: boolean
}

export interface RegisterUserInput {
  userId: string
  role?: 'admin' | 'user'
}

export interface RegisterUserResult {
  account_id: string
  user_id: string
  user_key: string
}

export interface RegenerateKeyResult {
  user_key: string
}

export interface SystemHealth {
  status: string
  healthy: boolean
  version?: string
}

export interface SystemReady {
  status: string
  checks: Record<string, string>
}

export interface SystemStatusResult {
  initialized: boolean
  user?: string
}

export interface ComponentStatus {
  name: string
  is_healthy: boolean
  has_errors: boolean
  status: string
}

export interface ObserverSystemResult {
  is_healthy: boolean
  components: Record<string, ComponentStatus>
  errors: string[]
}

export interface DebugHealthResult {
  healthy: boolean
}

export interface WaitProcessedQueueResult {
  processed: number
  requeue_count: number
  error_count: number
  errors: string[]
}

export type WaitProcessedResult = Record<string, WaitProcessedQueueResult>

interface OpenVikingEnvelope<T> {
  status: string
  result: T
  time?: number
}

function readErrorMessage(payload: unknown, fallback: string) {
  if (!payload) {
    return fallback
  }

  if (typeof payload === 'string') {
    return payload
  }

  if (typeof payload === 'object') {
    const data = payload as Record<string, unknown>
    if (typeof data.detail === 'string') {
      return data.detail
    }
    if (typeof data.message === 'string') {
      return data.message
    }
    if (typeof data.error === 'string') {
      return data.error
    }
  }

  return fallback
}

export class OpenVikingAdminApiError extends Error {
  status: number
  payload: unknown

  constructor(message: string, status: number, payload: unknown) {
    super(message)
    this.name = 'OpenVikingAdminApiError'
    this.status = status
    this.payload = payload
  }
}

class OpenVikingAdminClient {
  private http: AxiosInstance

  constructor(baseUrl: string, apiKey: string) {
    this.http = axios.create({
      baseURL: baseUrl.replace(/\/+$/, ''),
      headers: {
        'X-API-Key': apiKey,
      },
    })
  }

  private asApiError(error: unknown): OpenVikingAdminApiError {
    if (error instanceof OpenVikingAdminApiError) {
      return error
    }

    if (axios.isAxiosError(error)) {
      const status = error.response?.status ?? 0
      const payload = error.response?.data ?? null
      const message = readErrorMessage(payload, error.message || `Request failed with ${status}`)
      return new OpenVikingAdminApiError(message, status, payload)
    }

    if (error instanceof Error) {
      return new OpenVikingAdminApiError(error.message, 0, null)
    }

    return new OpenVikingAdminApiError('Request failed', 0, null)
  }

  private async requestEnvelope<T>(config: AxiosRequestConfig): Promise<T> {
    try {
      const response = await this.http.request<OpenVikingEnvelope<T>>(config)
      const envelope = response.data

      if (!envelope || envelope.status !== 'ok') {
        const message = readErrorMessage(envelope, 'Unexpected response format')
        throw new OpenVikingAdminApiError(message, response.status, envelope)
      }

      return envelope.result
    } catch (error) {
      throw this.asApiError(error)
    }
  }

  private async requestRaw<T>(config: AxiosRequestConfig): Promise<T> {
    try {
      const response = await this.http.request<T>(config)
      return response.data
    } catch (error) {
      throw this.asApiError(error)
    }
  }

  async detectRole(accountId: string): Promise<'root' | 'admin' | 'unknown'> {
    try {
      await this.listAccounts()
      return 'root'
    } catch (error) {
      if (!(error instanceof OpenVikingAdminApiError)) {
        return 'unknown'
      }

      if ((error.status === 401 || error.status === 403) && accountId) {
        try {
          await this.listUsers(accountId)
          return 'admin'
        } catch {
          return 'unknown'
        }
      }

      return 'unknown'
    }
  }

  listAccounts() {
    return this.requestEnvelope<AccountSummary[]>({
      url: '/api/v1/admin/accounts',
      method: 'GET',
    })
  }

  createAccount(input: CreateAccountInput) {
    return this.requestEnvelope<CreateAccountResult>({
      url: '/api/v1/admin/accounts',
      method: 'POST',
      data: {
        account_id: input.accountId,
        admin_user_id: input.adminUserId,
        isolate_user_scope_by_agent: Boolean(input.isolateUserScopeByAgent),
        isolate_agent_scope_by_user: Boolean(input.isolateAgentScopeByUser),
      },
    })
  }

  deleteAccount(accountId: string) {
    return this.requestEnvelope<{ account_id: string }>({
      url: `/api/v1/admin/accounts/${encodeURIComponent(accountId)}`,
      method: 'DELETE',
    })
  }

  listUsers(accountId: string) {
    return this.requestEnvelope<AccountUser[]>({
      url: `/api/v1/admin/accounts/${encodeURIComponent(accountId)}/users`,
      method: 'GET',
    })
  }

  registerUser(accountId: string, input: RegisterUserInput) {
    return this.requestEnvelope<RegisterUserResult>({
      url: `/api/v1/admin/accounts/${encodeURIComponent(accountId)}/users`,
      method: 'POST',
      data: {
        user_id: input.userId,
        role: input.role ?? 'user',
      },
    })
  }

  removeUser(accountId: string, userId: string) {
    return this.requestEnvelope<{ account_id: string; user_id: string }>({
      url: `/api/v1/admin/accounts/${encodeURIComponent(accountId)}/users/${encodeURIComponent(userId)}`,
      method: 'DELETE',
    })
  }

  setRole(accountId: string, userId: string, role: 'admin' | 'user') {
    return this.requestEnvelope<{ account_id: string; user_id: string; role: 'admin' | 'user' }>({
      url: `/api/v1/admin/accounts/${encodeURIComponent(accountId)}/users/${encodeURIComponent(userId)}/role`,
      method: 'PUT',
      data: { role },
    })
  }

  regenerateKey(accountId: string, userId: string) {
    return this.requestEnvelope<RegenerateKeyResult>({
      url: `/api/v1/admin/accounts/${encodeURIComponent(accountId)}/users/${encodeURIComponent(userId)}/key`,
      method: 'POST',
    })
  }

  health() {
    return this.requestRaw<SystemHealth>({
      url: '/health',
      method: 'GET',
    })
  }

  ready() {
    return this.requestRaw<SystemReady>({
      url: '/ready',
      method: 'GET',
    })
  }

  systemStatus() {
    return this.requestEnvelope<SystemStatusResult>({
      url: '/api/v1/system/status',
      method: 'GET',
    })
  }

  observerSystem() {
    return this.requestEnvelope<ObserverSystemResult>({
      url: '/api/v1/observer/system',
      method: 'GET',
    })
  }

  debugHealth() {
    return this.requestEnvelope<DebugHealthResult>({
      url: '/api/v1/debug/health',
      method: 'GET',
    })
  }

  waitProcessed(timeout?: number) {
    return this.requestEnvelope<WaitProcessedResult>({
      url: '/api/v1/system/wait',
      method: 'POST',
      data: typeof timeout === 'number' ? { timeout } : {},
    })
  }
}

export function createOpenVikingAdminClient(input: { baseUrl: string; apiKey: string }) {
  return new OpenVikingAdminClient(input.baseUrl, input.apiKey)
}
