import { z } from 'zod'
import { procedure, router, toTrpcError } from '../trpc'

const vikingUriSchema = z.string().startsWith('viking://')
const optionalPositiveTimeoutSchema = z.preprocess(
  (value) => (value === null || value === '' ? undefined : value),
  z.number().positive().optional(),
)
const optionalPositiveIntTimeoutSchema = z.preprocess(
  (value) => (value === null || value === '' ? undefined : value),
  z.number().int().positive().max(3600).optional(),
)

const fileNameFromUri = (uri: string) => {
  const normalized = uri.replace(/\/+$/, '')
  const lastSlash = normalized.lastIndexOf('/')
  if (lastSlash < 0 || lastSlash >= normalized.length - 1) {
    return normalized || 'resource'
  }
  return normalized.slice(lastSlash + 1)
}

const fileNameFromDisposition = (contentDisposition?: string) => {
  if (!contentDisposition) {
    return ''
  }

  const encodedMatch = /filename\*=UTF-8''([^;]+)/i.exec(contentDisposition)
  if (encodedMatch?.[1]) {
    try {
      return decodeURIComponent(encodedMatch[1]).trim()
    } catch {
      return encodedMatch[1].trim()
    }
  }

  const plainMatch = /filename="?([^"]+)"?/i.exec(contentDisposition)
  return plainMatch?.[1]?.trim() ?? ''
}

export const resourcesRouter = router({
  ls: procedure
    .input(
      z.object({
        uri: vikingUriSchema,
        simple: z.boolean().optional(),
        recursive: z.boolean().optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      try {
        return await ctx.openviking.listResources(input)
      } catch (error) {
        toTrpcError(error)
      }
    }),

  mkdir: procedure
    .input(
      z.object({
        uri: vikingUriSchema,
        description: z.string().trim().min(1).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        return await ctx.openviking.mkdirResource(input)
      } catch (error) {
        toTrpcError(error)
      }
    }),

  read: procedure
    .input(
      z.object({
        uri: vikingUriSchema,
        level: z.enum(['abstract', 'overview', 'read']),
      }),
    )
    .query(async ({ ctx, input }) => {
      try {
        return await ctx.openviking.readContent(input.level, input.uri)
      } catch (error) {
        toTrpcError(error)
      }
    }),

  download: procedure
    .input(
      z.object({
        uri: vikingUriSchema,
      }),
    )
    .query(async ({ ctx, input }) => {
      try {
        const result = await ctx.openviking.downloadContent(input.uri)
        const inferredName = fileNameFromDisposition(result.contentDisposition) || fileNameFromUri(input.uri)

        return {
          dataBase64: result.dataBase64,
          contentType: result.contentType,
          fileName: inferredName,
        }
      } catch (error) {
        toTrpcError(error)
      }
    }),

  addFromUrl: procedure
    .input(
      z.object({
        path: z.string().url(),
        to: z.string().optional(),
        parent: z.string().optional(),
        reason: z.string().optional(),
        instruction: z.string().optional(),
        wait: z.boolean().optional(),
        timeout: optionalPositiveTimeoutSchema,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        return await ctx.openviking.addResource({
          path: input.path,
          to: input.to,
          parent: input.parent,
          reason: input.reason,
          instruction: input.instruction,
          wait: input.wait,
          timeout: input.timeout,
        })
      } catch (error) {
        toTrpcError(error)
      }
    }),

  addFromUpload: procedure
    .input(
      z.object({
        fileName: z.string().min(1),
        mimeType: z.string().optional(),
        dataBase64: z.string().min(1),
        to: z.string().optional(),
        parent: z.string().optional(),
        reason: z.string().optional(),
        instruction: z.string().optional(),
        wait: z.boolean().optional(),
        timeout: optionalPositiveTimeoutSchema,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        const binary = Buffer.from(input.dataBase64, 'base64')
        const tempFile = await ctx.openviking.tempUpload({
          fileName: input.fileName,
          mimeType: input.mimeType,
          data: binary,
        })

        return await ctx.openviking.addResource({
          temp_file_id: tempFile.temp_file_id,
          to: input.to,
          parent: input.parent,
          reason: input.reason,
          instruction: input.instruction,
          wait: input.wait,
          timeout: input.timeout,
        })
      } catch (error) {
        toTrpcError(error)
      }
    }),

  mv: procedure
    .input(
      z.object({
        fromUri: vikingUriSchema,
        toUri: vikingUriSchema,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        return await ctx.openviking.moveResource(input.fromUri, input.toUri)
      } catch (error) {
        toTrpcError(error)
      }
    }),

  rm: procedure
    .input(
      z.object({
        uri: vikingUriSchema,
        recursive: z.boolean().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        return await ctx.openviking.removeResource(input.uri, Boolean(input.recursive))
      } catch (error) {
        toTrpcError(error)
      }
    }),

  wait: procedure
    .input(
      z.object({
        timeout: optionalPositiveIntTimeoutSchema,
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
