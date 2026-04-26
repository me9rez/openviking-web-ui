import { TRPCError, initTRPC } from '@trpc/server'
import { OpenVikingGateway, OpenVikingGatewayError } from './services/openviking'
import { VaultService } from './services/vault'
import { UserKeyRegistryService } from './services/userKeyRegistry'

export interface TrpcContext {
  openviking: OpenVikingGateway
  vault: VaultService
  userKeyRegistry: UserKeyRegistryService
  scope: {
    account?: string
    user?: string
  }
}

const t = initTRPC.context<TrpcContext>().create()

export const router = t.router
export const procedure = t.procedure

export function toTrpcError(error: unknown) {
  if (error instanceof TRPCError) {
    return error
  }

  if (error instanceof OpenVikingGatewayError) {
    const message = error.message
    const code =
      error.status === 401 || error.status === 403
        ? 'UNAUTHORIZED'
        : error.status === 404
          ? 'NOT_FOUND'
          : error.status === 409
            ? 'CONFLICT'
            : 'BAD_REQUEST'

    throw new TRPCError({
      code,
      message,
      cause: error,
    })
  }

  if (error instanceof Error) {
    throw new TRPCError({
      code: 'INTERNAL_SERVER_ERROR',
      message: error.message,
      cause: error,
    })
  }

  throw new TRPCError({
    code: 'INTERNAL_SERVER_ERROR',
    message: 'Unexpected server error',
    cause: error,
  })
}
