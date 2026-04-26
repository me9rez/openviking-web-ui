import { z } from 'zod'
import { procedure, router, toTrpcError } from '../trpc'

const vaultPathSchema = z
  .string()
  .min(1)
  .regex(/^[^:*?"<>|]+$/)

export const vaultRouter = router({
  tree: procedure.query(async ({ ctx }) => {
    try {
      return await ctx.vault.tree()
    } catch (error) {
      toTrpcError(error)
    }
  }),

  readDoc: procedure
    .input(
      z.object({
        path: vaultPathSchema,
      }),
    )
    .query(async ({ ctx, input }) => {
      try {
        return await ctx.vault.readDoc(input.path)
      } catch (error) {
        toTrpcError(error)
      }
    }),

  saveDoc: procedure
    .input(
      z.object({
        path: vaultPathSchema,
        frontmatter: z.record(z.string(), z.string()),
        content: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        return await ctx.vault.saveDoc(input)
      } catch (error) {
        toTrpcError(error)
      }
    }),

  createDoc: procedure
    .input(
      z.object({
        path: vaultPathSchema,
        title: z.string().optional(),
        template: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        return await ctx.vault.createDoc(input)
      } catch (error) {
        toTrpcError(error)
      }
    }),

  moveDoc: procedure
    .input(
      z.object({
        from: vaultPathSchema,
        to: vaultPathSchema,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        return await ctx.vault.moveDoc(input)
      } catch (error) {
        toTrpcError(error)
      }
    }),

  deleteDoc: procedure
    .input(
      z.object({
        path: vaultPathSchema,
        recursive: z.boolean().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        return await ctx.vault.deleteDoc(input)
      } catch (error) {
        toTrpcError(error)
      }
    }),

  search: procedure
    .input(
      z.object({
        query: z.string().min(1),
      }),
    )
    .query(async ({ ctx, input }) => {
      try {
        return await ctx.vault.search(input.query)
      } catch (error) {
        toTrpcError(error)
      }
    }),
})
