import { createFileRoute } from '@tanstack/react-router'
import { UploadPage } from '@/features/resources/UploadPage'

export const Route = createFileRoute('/upload')({
  component: UploadPage,
})
