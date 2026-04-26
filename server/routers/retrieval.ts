import { z } from 'zod'
import { procedure, router, toTrpcError } from '../trpc'

const retrievalInputSchema = z.object({
  query: z.string().trim().min(1),
  target_uri: z.string().trim().optional(),
  limit: z.number().int().positive().max(100).optional(),
  node_limit: z.number().int().positive().max(100).optional(),
  score_threshold: z.number().min(0).max(1).optional(),
})

export const retrievalRouter = router({
  find: procedure
    .input(retrievalInputSchema)
    .query(async ({ ctx, input }) => {
      try {
        return await ctx.openviking.searchFind(input)
      } catch (error) {
        toTrpcError(error)
      }
    }),

  search: procedure
    .input(
      retrievalInputSchema.extend({
        session_id: z.string().trim().optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      try {
        return await ctx.openviking.searchSearch(input)
      } catch (error) {
        toTrpcError(error)
      }
    }),
})
