import { createFileRoute, Navigate } from '@tanstack/react-router'
import { Building2, ShieldCheck, Users } from 'lucide-react'
import { Card, Typography } from 'antd'
import AdminAuthPanel from '@/features/admin/AdminAuthPanel'
import { useAdminRuntime } from '@/features/admin/admin-runtime'

export const Route = createFileRoute('/login')({
  component: LoginPage,
})

function LoginPage() {
  const { session, setSession } = useAdminRuntime()

  if (session) {
    return <Navigate to={session.role === 'root' ? '/admin/accounts' : '/knowledge-base'} />
  }

  return (
    <main className="login-shell">
      <div className="login-layout">
        <section className="login-left-panel">
          <div className="login-brand-row">
            <div className="login-brand-badge">OV</div>
            <span className="login-brand-name">Team Context Hub</span>
          </div>

          <div className="login-left-copy">
            <span className="login-left-kicker">团队知识库与 AI 问答平台</span>
            <Typography.Title level={1} className="login-left-title">
              Team Context Hub
            </Typography.Title>
            <Typography.Paragraph className="login-left-desc">
              上传文档、统一知识、智能问答、集成 OpenClaw
            </Typography.Paragraph>
          </div>

          <div className="login-capability-list">
            <article className="login-capability-item">
              <div className="login-capability-icon">
                <ShieldCheck size={22} />
              </div>
              <div>
                <Typography.Title level={4} className="login-capability-title">
                  文档上传与知识管理
                </Typography.Title>
                <Typography.Paragraph className="login-capability-desc">
                  支持多格式文档上传、结构化存储与权限控制，构建团队统一知识库。
                </Typography.Paragraph>
              </div>
            </article>

            <article className="login-capability-item">
              <div className="login-capability-icon">
                <Users size={22} />
              </div>
              <div>
                <Typography.Title level={4} className="login-capability-title">
                  AI 问答与来源引用
                </Typography.Title>
                <Typography.Paragraph className="login-capability-desc">
                  基于团队知识进行智能问答，精准引用来源，让回答更可靠。
                </Typography.Paragraph>
              </div>
            </article>

            <article className="login-capability-item">
              <div className="login-capability-icon">
                <Building2 size={22} />
              </div>
              <div>
                <Typography.Title level={4} className="login-capability-title">
                  OpenClaw 集成与模型配置
                </Typography.Title>
                <Typography.Paragraph className="login-capability-desc">
                  无缝对接 OpenClaw，灵活配置模型与参数，满足多样化业务需求。
                </Typography.Paragraph>
              </div>
            </article>
          </div>

          <p className="login-footnote">© 2024 Team Context Hub ｜ 基于 OpenViking 构建</p>
        </section>

        <section className="login-right-panel">
          <Card className="login-auth-shell">
            <AdminAuthPanel onSignedIn={setSession} embedded />
          </Card>
        </section>
      </div>
    </main>
  )
}
