import path from 'node:path'
import { createHTTPServer } from '@trpc/server/adapters/standalone'
import type { CreateHTTPContextOptions } from '@trpc/server/adapters/standalone'
import { appRouter } from './router'
import type { TrpcContext } from './trpc'
import { OpenVikingGateway } from './services/openviking'
import { VaultService } from './services/vault'
import { UserKeyRegistryService } from './services/userKeyRegistry'

const port = Number(process.env.TRPC_PORT ?? 3001)
const host = process.env.TRPC_HOST ?? '127.0.0.1'

const openvikingConfig = {
  baseUrl: process.env.OPENVIKING_BASE_URL ?? 'http://localhost:1933',
  apiKey: process.env.OPENVIKING_API_KEY ?? 'ov_root_api_key',
}

const vault = new VaultService(process.env.APP_VAULT_DIR ?? path.resolve(process.cwd(), 'data/vault'))
await vault.init()
const userKeyRegistry = new UserKeyRegistryService(
  process.env.APP_USER_KEY_REGISTRY_FILE ?? path.resolve(process.cwd(), 'data/user-keys.json'),
)
await userKeyRegistry.init()

const createContext = async (opts: CreateHTTPContextOptions): Promise<TrpcContext> => {
  const accountHeader = opts.req.headers['x-openviking-account']
  const userHeader = opts.req.headers['x-openviking-user']
  const apiKeyHeader = opts.req.headers['x-openviking-api-key']
  const account = Array.isArray(accountHeader) ? accountHeader[0] : accountHeader
  const user = Array.isArray(userHeader) ? userHeader[0] : userHeader
  const apiKey = Array.isArray(apiKeyHeader) ? apiKeyHeader[0] : apiKeyHeader

  const openviking = new OpenVikingGateway({
    ...openvikingConfig,
    apiKey: apiKey?.trim() ? apiKey : openvikingConfig.apiKey,
    scope: {
      account,
      user,
    },
  })

  return {
    openviking,
    vault,
    userKeyRegistry,
    scope: {
      account,
      user,
    },
  }
}

const server = createHTTPServer({
  router: appRouter,
  createContext,
  basePath: '/trpc/',
})

server.listen(port, host)
// eslint-disable-next-line no-console
console.log(`[trpc] listening on http://${host}:${port}/trpc`)
