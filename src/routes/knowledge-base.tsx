import { createFileRoute } from '@tanstack/react-router'
import { KnowledgeBasePage } from '@/features/resources/KnowledgeBasePage'

export const Route = createFileRoute('/knowledge-base')({
  component: KnowledgeBasePage,
})
