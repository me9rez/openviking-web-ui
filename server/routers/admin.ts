import { z } from 'zod'
import { procedure, router, toTrpcError } from '../trpc'

const accountIdSchema = z.string().min(1)
const userIdSchema = z.string().min(1)

export const adminRouter = router({
  detectRole: procedure
    .input(
      z.object({
        accountId: z.string().optional().default(''),
      }),
    )
    .query(async ({ ctx, input }) => {
      try {
        const role = await ctx.openviking.detectRole(input.accountId)
        return {
          role,
        }
      } catch (error) {
        toTrpcError(error)
      }
    }),

  listAccounts: procedure.query(async ({ ctx }) => {
    try {
      return await ctx.openviking.listAccounts()
    } catch (error) {
      toTrpcError(error)
    }
  }),

  createAccount: procedure
    .input(
      z.object({
        accountId: accountIdSchema,
        adminUserId: userIdSchema,
        isolateUserScopeByAgent: z.boolean().default(false),
        isolateAgentScopeByUser: z.boolean().default(false),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        const result = await ctx.openviking.createAccount({
          account_id: input.accountId,
          admin_user_id: input.adminUserId,
          isolate_user_scope_by_agent: input.isolateUserScopeByAgent,
          isolate_agent_scope_by_user: input.isolateAgentScopeByUser,
        })
        await ctx.userKeyRegistry.upsert({
          account_id: result.account_id,
          user_id: result.admin_user_id,
          user_key: result.user_key,
        })
        return result
      } catch (error) {
        toTrpcError(error)
      }
    }),

  deleteAccount: procedure
    .input(
      z.object({
        accountId: accountIdSchema,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        return await ctx.openviking.deleteAccount(input.accountId)
      } catch (error) {
        toTrpcError(error)
      }
    }),

  listUsers: procedure
    .input(
      z.object({
        accountId: accountIdSchema,
      }),
    )
    .query(async ({ ctx, input }) => {
      try {
        return await ctx.openviking.listUsers(input.accountId)
      } catch (error) {
        toTrpcError(error)
      }
    }),

  registerUser: procedure
    .input(
      z.object({
        accountId: accountIdSchema,
        userId: userIdSchema,
        role: z.enum(['admin', 'user']).default('user'),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        const result = await ctx.openviking.registerUser(input.accountId, {
          user_id: input.userId,
          role: input.role,
        })
        await ctx.userKeyRegistry.upsert({
          account_id: result.account_id,
          user_id: result.user_id,
          user_key: result.user_key,
        })
        return result
      } catch (error) {
        toTrpcError(error)
      }
    }),

  removeUser: procedure
    .input(
      z.object({
        accountId: accountIdSchema,
        userId: userIdSchema,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        return await ctx.openviking.removeUser(input.accountId, input.userId)
      } catch (error) {
        toTrpcError(error)
      }
    }),

  setRole: procedure
    .input(
      z.object({
        accountId: accountIdSchema,
        userId: userIdSchema,
        role: z.enum(['admin', 'user']),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        return await ctx.openviking.setRole(input.accountId, input.userId, input.role)
      } catch (error) {
        toTrpcError(error)
      }
    }),

  regenerateKey: procedure
    .input(
      z.object({
        accountId: accountIdSchema,
        userId: userIdSchema,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        const result = await ctx.openviking.regenerateKey(input.accountId, input.userId)
        await ctx.userKeyRegistry.upsert({
          account_id: input.accountId,
          user_id: input.userId,
          user_key: result.user_key,
        })
        return result
      } catch (error) {
        toTrpcError(error)
      }
    }),

  listUserCredentials: procedure.query(async ({ ctx }) => {
    try {
      const [accounts, keyRegistry] = await Promise.all([
        ctx.openviking.listAccounts(),
        ctx.userKeyRegistry.list(),
      ])

      const keyMap = new Map(
        keyRegistry.map((item) => [`${item.account_id}::${item.user_id}`, item]),
      )

      const usersByAccount = await Promise.all(
        accounts.map(async (account) => ({
          account_id: account.account_id,
          users: await ctx.openviking.listUsers(account.account_id),
        })),
      )

      return usersByAccount
        .flatMap((account) =>
          account.users.map((user) => {
            const key = keyMap.get(`${account.account_id}::${user.user_id}`)
            return {
              account_id: account.account_id,
              user_id: user.user_id,
              role: user.role,
              user_key: key?.user_key ?? '',
              has_key: Boolean(key?.user_key),
              updated_at: key?.updated_at ?? '',
            }
          }),
        )
        .sort((a, b) => {
          if (a.account_id !== b.account_id) {
            return a.account_id.localeCompare(b.account_id)
          }
          return a.user_id.localeCompare(b.user_id)
        })
      } catch (error) {
        toTrpcError(error)
      }
    }),
})
