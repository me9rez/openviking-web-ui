import { router } from './trpc'
import { adminRouter } from './routers/admin'
import { authRouter } from './routers/auth'
import { systemRouter } from './routers/system'
import { resourcesRouter } from './routers/resources'
import { vaultRouter } from './routers/vault'

export const appRouter = router({
  auth: authRouter,
  admin: adminRouter,
  system: systemRouter,
  resources: resourcesRouter,
  vault: vaultRouter,
})

export type AppRouter = typeof appRouter
