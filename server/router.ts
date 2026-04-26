import { router } from './trpc'
import { adminRouter } from './routers/admin'
import { authRouter } from './routers/auth'
import { systemRouter } from './routers/system'
import { resourcesRouter } from './routers/resources'
import { vaultRouter } from './routers/vault'
import { retrievalRouter } from './routers/retrieval'

export const appRouter = router({
  auth: authRouter,
  admin: adminRouter,
  system: systemRouter,
  resources: resourcesRouter,
  retrieval: retrievalRouter,
  vault: vaultRouter,
})

export type AppRouter = typeof appRouter
