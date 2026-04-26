import { createFileRoute } from '@tanstack/react-router'
import { ResourcesRedirect } from '@/features/resources/ResourcesRedirect'

export const Route = createFileRoute('/resources')({
  component: ResourcesRedirect,
})
