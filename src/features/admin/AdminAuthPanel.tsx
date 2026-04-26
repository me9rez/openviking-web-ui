import { useState } from 'react'
import { Building2, KeyRound, Lock, Mail, ShieldCheck } from 'lucide-react'
import { Alert, Button, Card, Checkbox, Divider, Flex, Form, Input, Segmented, Typography, message } from 'antd'
import type { AuthSession } from '@/lib/adminSession'
import { getErrorText, trpc } from '@/lib/trpcClient'

type LoginRole = 'root' | 'account_admin' | 'user'

interface RootFormValues {
  apiKey: string
}

interface NonRootFormValues {
  accountId: string
  userId: string
  userKey: string
}

interface AdminAuthPanelProps {
  onSignedIn: (session: AuthSession) => void
  embedded?: boolean
}

const ROOT_TEST_API_KEY = 'ov_root_api_key'
const NON_ROOT_TEST_CREDENTIALS: NonRootFormValues = {
  accountId: 'test_workspace',
  userId: 'test_workspace_admin',
  userKey: '0368ac6fdab3440d4609cac593951b0bd8281e9cb25949ae1214f51cda1062ff',
}

export default function AdminAuthPanel({ onSignedIn, embedded = false }: AdminAuthPanelProps) {
  const [role, setRole] = useState<LoginRole>('root')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [rememberMe, setRememberMe] = useState(true)
  const [rootForm] = Form.useForm<RootFormValues>()
  const [nonRootForm] = Form.useForm<NonRootFormValues>()

  const loginRoot = async (values: RootFormValues) => {
    setLoading(true)
    setError('')
    try {
      const result = await trpc.auth.loginRoot.mutate({
        apiKey: values.apiKey.trim(),
      })
      if (!result) {
        throw new Error('ROOT 登录失败')
      }
      onSignedIn(result)
      message.success('ROOT 登录成功')
    } catch (unknownError) {
      setError(getErrorText(unknownError, 'ROOT 登录失败'))
    } finally {
      setLoading(false)
    }
  }

  const loginNonRoot = async (values: NonRootFormValues) => {
    setLoading(true)
    setError('')
    try {
      const result = await trpc.auth.loginNonRoot.mutate({
        role: role === 'account_admin' ? 'account_admin' : 'user',
        accountId: values.accountId.trim(),
        userId: values.userId.trim(),
        userKey: values.userKey.trim(),
      })
      if (!result) {
        throw new Error('登录失败')
      }
      onSignedIn(result)
      message.success('登录成功')
    } catch (unknownError) {
      setError(getErrorText(unknownError, '登录失败'))
    } finally {
      setLoading(false)
    }
  }

  const notifyComingSoon = (feature: string) => {
    message.info(`${feature} 暂未开放`)
  }

  const content = (
    <Flex vertical gap={16} className="w-full">
      <div className="login-auth-tag-row">
        <span className="login-auth-tag-item">
          <ShieldCheck size={16} />
          安全连接
        </span>
        <span className="login-auth-tag-divider">|</span>
        <span className="login-auth-tag-item">
          <Building2 size={16} />
          多租户
        </span>
        <span className="login-auth-tag-divider">|</span>
        <span className="login-auth-tag-item">
          <KeyRound size={16} />
          企业级
        </span>
      </div>

      <div className="text-center">
        <Typography.Title level={1} className="login-auth-title">
          登录
        </Typography.Title>
        <Typography.Paragraph className="login-auth-subtitle">
          登录 Team Context Hub
        </Typography.Paragraph>
      </div>

      <Form.Item className="mb-0" label="登录类型">
        <Segmented
          block
          shape="round"
          size="large"
          value={role}
          onChange={(nextValue) => {
            const nextRole = nextValue as LoginRole
            setRole(nextRole)
            setError('')

            if (nextRole === 'root') {
              rootForm.setFieldsValue({ apiKey: ROOT_TEST_API_KEY })
              return
            }

            nonRootForm.setFieldsValue({ ...NON_ROOT_TEST_CREDENTIALS })
          }}
          options={[
            { label: 'ROOT', value: 'root' },
            { label: 'Account Admin', value: 'account_admin' },
            { label: 'User', value: 'user' },
          ]}
        />
      </Form.Item>

      {error ? <Alert type="error" showIcon title={error} /> : null}

      {role === 'root' ? (
        <Form<RootFormValues>
          key="root-form"
          layout="vertical"
          form={rootForm}
          onFinish={loginRoot}
          className="login-form-grid"
          initialValues={{ apiKey: ROOT_TEST_API_KEY }}
        >
          <Form.Item
            label="OPENVIKING_API_KEY"
            name="apiKey"
            rules={[{ required: true, message: '请输入 ROOT API Key' }]}
          >
            <Input.Password
              size="large"
              placeholder="输入 ROOT API Key"
              prefix={<KeyRound size={16} />}
            />
          </Form.Item>
          <div className="login-inline-actions">
            <Checkbox checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)}>
              记住我
            </Checkbox>
            <button
              type="button"
              className="login-link-btn"
              onClick={() => notifyComingSoon('重置 ROOT Key')}
            >
              忘记凭据？
            </button>
          </div>

          <Form.Item className="mb-0">
            <Button type="primary" htmlType="submit" loading={loading} size="large" className="login-primary-btn">
              以 ROOT 登录
            </Button>
          </Form.Item>
        </Form>
      ) : (
        <Form<NonRootFormValues>
          key={`non-root-${role}`}
          layout="vertical"
          form={nonRootForm}
          onFinish={loginNonRoot}
          className="login-form-grid"
          initialValues={NON_ROOT_TEST_CREDENTIALS}
        >
          <Form.Item
            label="工作区 / Account"
            name="accountId"
            rules={[{ required: true, message: '请输入 account_id' }]}
          >
            <Input size="large" placeholder="例如 acme" prefix={<Building2 size={16} />} />
          </Form.Item>
          <Form.Item
            label="邮箱 / 用户名"
            name="userId"
            rules={[{ required: true, message: '请输入 user_id' }]}
          >
            <Input size="large" placeholder="例如 alice@company.com" prefix={<Mail size={16} />} />
          </Form.Item>
          <Form.Item
            label="密码"
            name="userKey"
            rules={[{ required: true, message: '请输入 user_key' }]}
          >
            <Input.Password size="large" placeholder="请输入密码" prefix={<Lock size={16} />} />
          </Form.Item>
          <div className="login-inline-actions">
            <Checkbox checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)}>
              记住我
            </Checkbox>
            <button
              type="button"
              className="login-link-btn"
              onClick={() => notifyComingSoon('忘记密码')}
            >
              忘记密码？
            </button>
          </div>

          <Form.Item className="mb-0">
            <Button type="primary" htmlType="submit" loading={loading} size="large" className="login-primary-btn">
              登录
            </Button>
          </Form.Item>
        </Form>
      )}

      <Button size="large" className="login-secondary-btn" onClick={() => notifyComingSoon('SSO 登录')}>
        使用 SSO 登录
      </Button>

      <Divider className="!my-0">或</Divider>

      <div className="login-oauth-grid">
        <Button size="large" onClick={() => notifyComingSoon('GitHub 登录')}>
          GitHub
        </Button>
        <Button size="large" onClick={() => notifyComingSoon('Google 登录')}>
          Google
        </Button>
      </div>

      <div className="login-auth-help">
        <Typography.Paragraph className="!mb-1">
          支持 OpenViking 多租户 account / user 登录
        </Typography.Paragraph>
        <Typography.Paragraph className="!mb-0">认证模式：api_key / trusted</Typography.Paragraph>
      </div>

      <Typography.Text type="secondary" className="text-center">
        还没有账号？
        <button
          type="button"
          className="login-link-btn ml-1"
          onClick={() => notifyComingSoon('联系管理员')}
        >
          联系管理员
        </button>
      </Typography.Text>
    </Flex>
  )

  if (embedded) {
    return content
  }

  return (
    <Card title="登录 OpenViking 控制台" className="island-shell border-0">
      {content}
    </Card>
  )
}
