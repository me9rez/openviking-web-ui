import { createFileRoute } from '@tanstack/react-router'
import { AdminAccountsRedirect } from '@/features/admin/AdminRouteRedirects'

export const Route = createFileRoute('/admin/accounts')({
  component: AdminAccountsRedirect,
})
