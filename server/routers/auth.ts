import { z } from 'zod'
import { procedure, router, toTrpcError } from '../trpc'
import { OpenVikingGateway } from '../services/openviking'

const nonEmpty = z.string().trim().min(1)

export const authRouter = router({
  loginRoot: procedure
    .input(
      z.object({
        apiKey: nonEmpty,
      }),
    )
    .mutation(async ({ input }) => {
      try {
        const gateway = new OpenVikingGateway({
          baseUrl: process.env.OPENVIKING_BASE_URL ?? 'http://localhost:1933',
          apiKey: input.apiKey.trim(),
        })
        await gateway.listAccounts()

        return {
          role: 'root' as const,
          accountId: '',
          userId: '',
          apiKey: input.apiKey.trim(),
        }
      } catch (error) {
        toTrpcError(error)
      }
    }),

  loginNonRoot: procedure
    .input(
      z.object({
        role: z.enum(['account_admin', 'user']),
        accountId: nonEmpty,
        userId: nonEmpty,
        userKey: nonEmpty,
      }),
    )
    .mutation(async ({ input }) => {
      return {
        role: input.role,
        accountId: input.accountId.trim(),
        userId: input.userId.trim(),
        apiKey: input.userKey.trim(),
      }
    }),
})
