import { createFileRoute, Navigate } from '@tanstack/react-router'
import { Card, Flex, Tag, Typography } from 'antd'
import AdminAuthPanel from '@/features/admin/AdminAuthPanel'
import { useAdminRuntime } from '@/features/admin/admin-runtime'

export const Route = createFileRoute('/login')({
  component: LoginPage,
})

function LoginPage() {
  const { session, setSession } = useAdminRuntime()

  if (session) {
    return <Navigate to={session.role === 'root' ? '/admin/accounts' : '/resources'} />
  }

  return (
    <main className="h-dvh w-full overflow-hidden px-4 py-4 md:px-8 md:py-8">
      <div className="mx-auto flex h-full w-full max-w-6xl items-center">
        <Card className="island-shell w-full border-0">
          <div className="grid w-full grid-cols-1 items-start gap-6 lg:grid-cols-2">
            <Flex vertical gap={24} className="w-full">
              <Flex vertical gap={14}>
                <Tag color="blue" className="w-fit px-3 py-1 text-xs font-semibold tracking-wide">
                  OPENVIKING PLATFORM
                </Tag>
                <Typography.Title level={1} className="!mb-0 display-title !text-4xl !leading-tight">
                  统一租户登录入口
                </Typography.Title>
                <Typography.Paragraph className="!mb-0 text-base text-[var(--sea-ink-soft)]">
                  Root、Account Admin 与 User 使用同一入口登录，登录凭据将用于资源浏览与上传链路。
                </Typography.Paragraph>
              </Flex>

              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="feature-card rounded-xl border border-[var(--line)] p-4">
                  <Typography.Text strong>Root 管理</Typography.Text>
                  <Typography.Paragraph className="!mb-0 mt-1 text-sm text-[var(--sea-ink-soft)]">
                    可访问 admin、system、resources 全部页面。
                  </Typography.Paragraph>
                </div>
                <div className="feature-card rounded-xl border border-[var(--line)] p-4">
                  <Typography.Text strong>租户用户</Typography.Text>
                  <Typography.Paragraph className="!mb-0 mt-1 text-sm text-[var(--sea-ink-soft)]">
                    使用 account_id、user_id、user_key 登录资源空间。
                  </Typography.Paragraph>
                </div>
              </div>
            </Flex>

            <div className="w-full">
              <Typography.Title level={4} className="!mb-4">
                登录 OpenViking 控制台
              </Typography.Title>
              <AdminAuthPanel onSignedIn={setSession} embedded />
            </div>
          </div>
        </Card>
      </div>
    </main>
  )
}
