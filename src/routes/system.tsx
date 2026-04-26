import { Navigate, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/system')({
  component: SystemRouteRedirect,
})

function SystemRouteRedirect() {
  return <Navigate to="/dashboard" />
}
