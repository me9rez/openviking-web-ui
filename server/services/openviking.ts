import axios, { type AxiosRequestConfig } from 'axios'

interface OpenVikingEnvelope<T> {
  status: string
  result: T
  error?: unknown
}

function readErrorMessage(payload: unknown, fallback: string) {
  if (!payload) {
    return fallback
  }

  if (typeof payload === 'string') {
    return payload
  }

  if (typeof payload === 'object') {
    const record = payload as Record<string, unknown>
    const nestedError =
      record.error && typeof record.error === 'object'
        ? (record.error as Record<string, unknown>)
        : null
    if (typeof record.detail === 'string') {
      return record.detail
    }
    if (typeof record.message === 'string') {
      return record.message
    }
    if (typeof record.error === 'string') {
      return record.error
    }
    if (nestedError && typeof nestedError.message === 'string') {
      return nestedError.message
    }
  }

  return fallback
}

export class OpenVikingGatewayError extends Error {
  status: number
  payload: unknown

  constructor(message: string, status: number, payload: unknown) {
    super(message)
    this.name = 'OpenVikingGatewayError'
    this.status = status
    this.payload = payload
  }
}

export interface OpenVikingGatewayConfig {
  baseUrl: string
  apiKey: string
  scope?: {
    account?: string
    user?: string
  }
}

export class OpenVikingGateway {
  private baseUrl: string
  private apiKey: string
  private scope?: {
    account?: string
    user?: string
  }

  constructor(config: OpenVikingGatewayConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, '')
    this.apiKey = config.apiKey
    this.scope = config.scope
  }

  private requestConfig(config: AxiosRequestConfig): AxiosRequestConfig {
    const scopeHeaders: Record<string, string> = {}
    if (this.scope?.account) {
      scopeHeaders['X-OpenViking-Account'] = this.scope.account
    }
    if (this.scope?.user) {
      scopeHeaders['X-OpenViking-User'] = this.scope.user
    }

    return {
      ...config,
      baseURL: this.baseUrl,
      headers: {
        'X-API-Key': this.apiKey,
        ...scopeHeaders,
        ...(config.headers ?? {}),
      },
    }
  }

  private toGatewayError(error: unknown): OpenVikingGatewayError {
    if (error instanceof OpenVikingGatewayError) {
      return error
    }

    if (axios.isAxiosError(error)) {
      const status = error.response?.status ?? 0
      const payload = error.response?.data ?? null
      const message = readErrorMessage(payload, error.message || `Request failed (${status})`)
      return new OpenVikingGatewayError(message, status, payload)
    }

    if (error instanceof Error) {
      return new OpenVikingGatewayError(error.message, 0, null)
    }

    return new OpenVikingGatewayError('Unknown request error', 0, null)
  }

  private async requestEnvelope<T>(config: AxiosRequestConfig): Promise<T> {
    try {
      const response = await axios.request<OpenVikingEnvelope<T>>(this.requestConfig(config))
      if (!response.data || response.data.status !== 'ok') {
        throw new OpenVikingGatewayError(
          readErrorMessage(response.data, 'Unexpected response envelope'),
          response.status,
          response.data,
        )
      }
      return response.data.result
    } catch (error) {
      throw this.toGatewayError(error)
    }
  }

  private async requestRaw<T>(config: AxiosRequestConfig): Promise<T> {
    try {
      const response = await axios.request<T>(this.requestConfig(config))
      return response.data
    } catch (error) {
      throw this.toGatewayError(error)
    }
  }

  ensureConfigured() {
    if (!this.apiKey.trim()) {
      throw new OpenVikingGatewayError('OPENVIKING_API_KEY is not configured on server', 0, null)
    }
  }

  async detectRole(accountId: string): Promise<'root' | 'admin' | 'unknown'> {
    this.ensureConfigured()

    try {
      await this.listAccounts()
      return 'root'
    } catch (error) {
      if (!(error instanceof OpenVikingGatewayError)) {
        return 'unknown'
      }

      if ((error.status === 401 || error.status === 403) && accountId.trim()) {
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
    this.ensureConfigured()
    return this.requestEnvelope<Array<{ account_id: string; created_at?: string; user_count?: number }>>({
      url: '/api/v1/admin/accounts',
      method: 'GET',
    })
  }

  createAccount(input: {
    account_id: string
    admin_user_id: string
    isolate_user_scope_by_agent: boolean
    isolate_agent_scope_by_user: boolean
  }) {
    this.ensureConfigured()
    return this.requestEnvelope<{
      account_id: string
      admin_user_id: string
      user_key: string
      isolate_user_scope_by_agent: boolean
      isolate_agent_scope_by_user: boolean
    }>({
      url: '/api/v1/admin/accounts',
      method: 'POST',
      data: input,
    })
  }

  deleteAccount(accountId: string) {
    this.ensureConfigured()
    return this.requestEnvelope<{ account_id: string }>({
      url: `/api/v1/admin/accounts/${encodeURIComponent(accountId)}`,
      method: 'DELETE',
    })
  }

  listUsers(accountId: string) {
    this.ensureConfigured()
    return this.requestEnvelope<Array<{ user_id: string; role: 'root' | 'admin' | 'user' }>>({
      url: `/api/v1/admin/accounts/${encodeURIComponent(accountId)}/users`,
      method: 'GET',
    })
  }

  registerUser(accountId: string, input: { user_id: string; role: 'admin' | 'user' }) {
    this.ensureConfigured()
    return this.requestEnvelope<{ account_id: string; user_id: string; user_key: string }>({
      url: `/api/v1/admin/accounts/${encodeURIComponent(accountId)}/users`,
      method: 'POST',
      data: input,
    })
  }

  removeUser(accountId: string, userId: string) {
    this.ensureConfigured()
    return this.requestEnvelope<{ account_id: string; user_id: string }>({
      url: `/api/v1/admin/accounts/${encodeURIComponent(accountId)}/users/${encodeURIComponent(userId)}`,
      method: 'DELETE',
    })
  }

  setRole(accountId: string, userId: string, role: 'admin' | 'user') {
    this.ensureConfigured()
    return this.requestEnvelope<{ account_id: string; user_id: string; role: 'admin' | 'user' }>({
      url: `/api/v1/admin/accounts/${encodeURIComponent(accountId)}/users/${encodeURIComponent(userId)}/role`,
      method: 'PUT',
      data: { role },
    })
  }

  regenerateKey(accountId: string, userId: string) {
    this.ensureConfigured()
    return this.requestEnvelope<{ user_key: string }>({
      url: `/api/v1/admin/accounts/${encodeURIComponent(accountId)}/users/${encodeURIComponent(userId)}/key`,
      method: 'POST',
    })
  }

  health() {
    this.ensureConfigured()
    return this.requestRaw<{ status: string; healthy: boolean; version?: string }>({
      url: '/health',
      method: 'GET',
    })
  }

  ready() {
    this.ensureConfigured()
    return this.requestRaw<{ status: string; checks: Record<string, string> }>({
      url: '/ready',
      method: 'GET',
    })
  }

  systemStatus() {
    this.ensureConfigured()
    return this.requestEnvelope<{ initialized: boolean; user?: string }>({
      url: '/api/v1/system/status',
      method: 'GET',
    })
  }

  observerSystem() {
    this.ensureConfigured()
    return this.requestEnvelope<{
      is_healthy: boolean
      errors: string[]
      components: Record<string, { name: string; is_healthy: boolean; has_errors: boolean; status: string }>
    }>({
      url: '/api/v1/observer/system',
      method: 'GET',
    })
  }

  debugHealth() {
    this.ensureConfigured()
    return this.requestEnvelope<{ healthy: boolean }>({
      url: '/api/v1/debug/health',
      method: 'GET',
    })
  }

  waitProcessed(timeout?: number) {
    this.ensureConfigured()
    return this.requestEnvelope<Record<string, { processed: number; requeue_count: number; error_count: number; errors: string[] }>>({
      url: '/api/v1/system/wait',
      method: 'POST',
      data: typeof timeout === 'number' ? { timeout } : {},
    })
  }

  async tempUpload(input: { fileName: string; mimeType?: string; data: Buffer }) {
    this.ensureConfigured()

    const form = new FormData()
    const blob = new Blob([new Uint8Array(input.data)], {
      type: input.mimeType || 'application/octet-stream',
    })
    form.append('file', blob, input.fileName)

    try {
      const response = await fetch(`${this.baseUrl}/api/v1/resources/temp_upload`, {
        method: 'POST',
        headers: {
          'X-API-Key': this.apiKey,
          ...(this.scope?.account ? { 'X-OpenViking-Account': this.scope.account } : {}),
          ...(this.scope?.user ? { 'X-OpenViking-User': this.scope.user } : {}),
        },
        body: form,
      })

      const raw = await response.text()
      let payload: unknown = raw
      if (raw) {
        try {
          payload = JSON.parse(raw)
        } catch {
          payload = raw
        }
      }

      if (!response.ok) {
        throw new OpenVikingGatewayError(
          readErrorMessage(payload, `Temp upload failed (${response.status})`),
          response.status,
          payload,
        )
      }

      const envelope = payload as OpenVikingEnvelope<{ temp_file_id: string }> | null
      if (!envelope || envelope.status !== 'ok' || !envelope.result?.temp_file_id) {
        throw new OpenVikingGatewayError(
          readErrorMessage(payload, 'Temp upload failed: invalid response payload'),
          response.status,
          payload,
        )
      }

      return envelope.result
    } catch (error) {
      throw this.toGatewayError(error)
    }
  }

  addResource(input: {
    path?: string
    temp_file_id?: string
    to?: string
    parent?: string
    reason?: string
    instruction?: string
    wait?: boolean
    timeout?: number
  }) {
    this.ensureConfigured()
    return this.requestEnvelope<{
      status: string
      root_uri: string
      source_path?: string
      queue_status?: unknown
      errors?: string[]
    }>({
      url: '/api/v1/resources',
      method: 'POST',
      data: input,
    })
  }

  listResources(input: { uri: string; simple?: boolean; recursive?: boolean }) {
    this.ensureConfigured()
    return this.requestEnvelope<Array<{ name: string; size: number; isDir: boolean; uri: string }>>({
      url: '/api/v1/fs/ls',
      method: 'GET',
      params: {
        uri: input.uri,
        simple: input.simple,
        recursive: input.recursive,
      },
    })
  }

  mkdirResource(input: { uri: string; description?: string }) {
    this.ensureConfigured()
    return this.requestEnvelope<{ uri: string }>({
      url: '/api/v1/fs/mkdir',
      method: 'POST',
      data: {
        uri: input.uri,
        ...(typeof input.description === 'string' ? { description: input.description } : {}),
      },
    })
  }

  readContent(level: 'abstract' | 'overview' | 'read', uri: string) {
    this.ensureConfigured()
    const endpoint =
      level === 'abstract'
        ? '/api/v1/content/abstract'
        : level === 'overview'
          ? '/api/v1/content/overview'
          : '/api/v1/content/read'

    return this.requestEnvelope<string>({
      url: endpoint,
      method: 'GET',
      params: { uri },
    })
  }

  async downloadContent(uri: string) {
    this.ensureConfigured()
    try {
      const response = await axios.request<ArrayBuffer>(
        this.requestConfig({
          url: '/api/v1/content/download',
          method: 'GET',
          params: { uri },
          responseType: 'arraybuffer',
        }),
      )

      const contentTypeHeader = response.headers?.['content-type']
      const contentDispositionHeader = response.headers?.['content-disposition']

      return {
        dataBase64: Buffer.from(response.data).toString('base64'),
        contentType: Array.isArray(contentTypeHeader) ? contentTypeHeader[0] : contentTypeHeader,
        contentDisposition: Array.isArray(contentDispositionHeader)
          ? contentDispositionHeader[0]
          : contentDispositionHeader,
      }
    } catch (error) {
      throw this.toGatewayError(error)
    }
  }

  moveResource(fromUri: string, toUri: string) {
    this.ensureConfigured()
    return this.requestEnvelope<{ from: string; to: string }>({
      url: '/api/v1/fs/mv',
      method: 'POST',
      data: {
        from_uri: fromUri,
        to_uri: toUri,
      },
    })
  }

  removeResource(uri: string, recursive = false) {
    this.ensureConfigured()
    return this.requestEnvelope<{ uri: string }>({
      url: '/api/v1/fs',
      method: 'DELETE',
      params: {
        uri,
        recursive,
      },
    })
  }

  searchFind(input: {
    query: string
    target_uri?: string
    limit?: number
    node_limit?: number
    score_threshold?: number
    session_id?: string
  }) {
    this.ensureConfigured()
    return this.requestEnvelope<{
      memories: Array<Record<string, unknown>>
      resources: Array<Record<string, unknown>>
      skills: Array<Record<string, unknown>>
      query_plan?: Record<string, unknown>
      total: number
    }>({
      url: '/api/v1/search/find',
      method: 'POST',
      data: input,
    })
  }

  searchSearch(input: {
    query: string
    target_uri?: string
    limit?: number
    node_limit?: number
    score_threshold?: number
    session_id?: string
  }) {
    this.ensureConfigured()
    return this.requestEnvelope<{
      memories: Array<Record<string, unknown>>
      resources: Array<Record<string, unknown>>
      skills: Array<Record<string, unknown>>
      query_plan?: Record<string, unknown>
      total: number
    }>({
      url: '/api/v1/search/search',
      method: 'POST',
      data: input,
    })
  }
}
