import { createFileRoute } from '@tanstack/react-router'
import { AdminAccountUsersRedirect } from '@/features/admin/AdminRouteRedirects'

export const Route = createFileRoute('/admin/accounts/$accountId/users')({
  component: AdminAccountUsersRedirect,
})
