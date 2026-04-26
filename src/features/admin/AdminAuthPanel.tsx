import { useState } from 'react'
import { Alert, Button, Card, Flex, Form, Input, Radio, Typography, message } from 'antd'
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

export default function AdminAuthPanel({ onSignedIn, embedded = false }: AdminAuthPanelProps) {
  const [role, setRole] = useState<LoginRole>('root')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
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

  const content = (
    <Flex vertical gap={16} className="w-full">
      <Form.Item className="mb-0" label="登录类型">
        <Radio.Group
          value={role}
          optionType="button"
          onChange={(event) => {
            setRole(event.target.value as LoginRole)
            setError('')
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
        <Form<RootFormValues> layout="vertical" form={rootForm} onFinish={loginRoot}>
          <Form.Item
            label="OPENVIKING_API_KEY"
            name="apiKey"
            rules={[{ required: true, message: '请输入 ROOT API Key' }]}
          >
            <Input.Password placeholder="输入 ROOT API Key" />
          </Form.Item>
          <Form.Item className="mb-0">
            <Button type="primary" htmlType="submit" loading={loading}>
              以 ROOT 登录
            </Button>
          </Form.Item>
        </Form>
      ) : (
        <Form<NonRootFormValues> layout="vertical" form={nonRootForm} onFinish={loginNonRoot}>
          <Form.Item
            label="account_id"
            name="accountId"
            rules={[{ required: true, message: '请输入 account_id' }]}
          >
            <Input placeholder="例如 acme" />
          </Form.Item>
          <Form.Item
            label="user_id"
            name="userId"
            rules={[{ required: true, message: '请输入 user_id' }]}
          >
            <Input placeholder="例如 bob" />
          </Form.Item>
          <Form.Item
            label="user_key"
            name="userKey"
            rules={[{ required: true, message: '请输入 user_key' }]}
          >
            <Input.Password placeholder="例如 d91f5b2a..." />
          </Form.Item>
          <Form.Item className="mb-0">
            <Button type="primary" htmlType="submit" loading={loading}>
              登录并进入资源管理
            </Button>
          </Form.Item>
        </Form>
      )}

      <Typography.Text type="secondary">
        非 ROOT 登录需要同时提供 account_id、user_id、user_key。登录后会保存用于资源上传。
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
