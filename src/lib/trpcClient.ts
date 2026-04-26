import { TRPCClientError, createTRPCProxyClient, httpBatchLink } from '@trpc/client'
import type { AppRouter } from '../../server/router'
import { loadAdminSession } from './adminSession'

interface TrpcScopeOverride {
  accountId: string
  userId: string
}

let trpcScopeOverride: TrpcScopeOverride | null = null
let trpcApiKeyOverride: string | null = null

export function setTrpcScopeOverride(next: TrpcScopeOverride | null) {
  trpcScopeOverride = next
}

export function setTrpcApiKeyOverride(next: string | null) {
  trpcApiKeyOverride = next?.trim() ? next.trim() : null
}

export const trpc = createTRPCProxyClient<AppRouter>({
  links: [
    httpBatchLink({
      url: '/trpc',
      headers() {
        const session = loadAdminSession()
        if (!session) {
          return {}
        }

        const headers: Record<string, string> = {}
        const apiKey = trpcApiKeyOverride ?? session.apiKey
        if (apiKey) {
          headers['X-OpenViking-Api-Key'] = apiKey
        }

        const accountId =
          session.role === 'root' ? trpcScopeOverride?.accountId ?? '' : session.accountId
        const userId = session.role === 'root' ? trpcScopeOverride?.userId ?? '' : session.userId

        if (accountId) {
          headers['X-OpenViking-Account'] = accountId
        }
        if (userId) {
          headers['X-OpenViking-User'] = userId
        }
        return headers
      },
    }),
  ],
})

export function getErrorText(error: unknown, fallback: string) {
  if (!error) {
    return fallback
  }

  if (error instanceof TRPCClientError) {
    return error.message
  }

  if (error instanceof Error) {
    return error.message
  }

  return fallback
}
