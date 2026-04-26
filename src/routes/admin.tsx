import { Alert, Card, Flex, Space, Tag } from 'antd'
import { Navigate, Outlet, createFileRoute } from '@tanstack/react-router'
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

  return (
    <main className="h-full w-full overflow-y-auto px-4 py-6">
      <Card className="island-shell mb-5 border-0">
        <Flex vertical gap={12} className="w-full">
          <Space size={8} wrap>
            <Tag color={session.role === 'root' ? 'gold' : 'blue'}>{session.role.toUpperCase()}</Tag>
            {session.accountId ? <Tag>{session.accountId}</Tag> : null}
          </Space>
          <Alert
            type="warning"
            showIcon
            title="安全提示"
            description="当前请求由 tRPC 后端代理，ROOT 可访问租户管理与系统管理功能。"
          />
        </Flex>
      </Card>

      <Outlet />
    </main>
  )
}
