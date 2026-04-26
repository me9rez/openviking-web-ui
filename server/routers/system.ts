import { z } from 'zod'
import { procedure, router, toTrpcError } from '../trpc'

export const systemRouter = router({
  health: procedure.query(async ({ ctx }) => {
    try {
      return await ctx.openviking.health()
    } catch (error) {
      toTrpcError(error)
    }
  }),

  ready: procedure.query(async ({ ctx }) => {
    try {
      return await ctx.openviking.ready()
    } catch (error) {
      toTrpcError(error)
    }
  }),

  status: procedure.query(async ({ ctx }) => {
    try {
      return await ctx.openviking.systemStatus()
    } catch (error) {
      toTrpcError(error)
    }
  }),

  observer: procedure.query(async ({ ctx }) => {
    try {
      return await ctx.openviking.observerSystem()
    } catch (error) {
      toTrpcError(error)
    }
  }),

  debugHealth: procedure.query(async ({ ctx }) => {
    try {
      return await ctx.openviking.debugHealth()
    } catch (error) {
      toTrpcError(error)
    }
  }),

  waitProcessed: procedure
    .input(
      z.object({
        timeout: z.number().int().min(1).max(3600).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        return await ctx.openviking.waitProcessed(input.timeout)
      } catch (error) {
        toTrpcError(error)
      }
    }),
})
