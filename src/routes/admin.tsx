import { Navigate, createFileRoute } from '@tanstack/react-router'
import { AdminPermissionsPage } from '@/features/admin/AdminPermissionsPage'
import { useAdminRuntime } from '@/features/admin/admin-runtime'

export const Route = createFileRoute('/admin')({
  component: AdminRouteInner,
})

function AdminRouteInner() {
  const { session } = useAdminRuntime()

  if (!session) {
    return <Navigate to="/login" />
  }

  if (session.role !== 'root') {
    return <Navigate to="/knowledge-base" />
  }

  return <AdminPermissionsPage />
}
