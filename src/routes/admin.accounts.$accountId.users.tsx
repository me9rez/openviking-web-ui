import { useMemo, useState } from 'react'
import {
  Alert,
  Button,
  Card,
  Flex,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useRequest } from 'ahooks'
import { useAdminRuntime } from '@/features/admin/admin-runtime'
import { getErrorText, trpc } from '@/lib/trpcClient'
import { getStoredUserKeysByAccount, setStoredUserKey } from '@/lib/adminUserKeys'

interface RegisterUserValues {
  userId: string
  role: 'admin' | 'user'
}

interface AccountUser {
  user_id: string
  role: 'admin' | 'user' | 'root'
}

interface AccountUserRow extends AccountUser {
  key: string
  userKey: string
}

export const Route = createFileRoute('/admin/accounts/$accountId/users')({
  component: AccountUsersPage,
})

function AccountUsersPage() {
  const { accountId } = Route.useParams()
  const navigate = useNavigate()
  const { session } = useAdminRuntime()
  const [form] = Form.useForm<RegisterUserValues>()
  const [createOpen, setCreateOpen] = useState(false)
  const [keyVisibility, setKeyVisibility] = useState<Record<string, boolean>>({})
  const [selectedUserKey, setSelectedUserKey] = useState('')

  const isRoot = session?.role === 'root'
  const canManage = isRoot || session?.accountId === accountId

  const usersRequest = useRequest(
    async () => {
      if (!canManage) {
        return [] as AccountUser[]
      }

      return await trpc.admin.listUsers.query({ accountId })
    },
    {
      refreshDeps: [accountId, canManage],
    },
  )

  const registerUserRequest = useRequest(
    async (values: RegisterUserValues) => {
      return await trpc.admin.registerUser.mutate({
        accountId,
        userId: values.userId.trim(),
        role: values.role,
      })
    },
    {
      manual: true,
      onSuccess: async (result) => {
        if (!result) {
          return
        }
        setStoredUserKey(accountId, result.user_id, result.user_key)
        setSelectedUserKey(result.user_key)
        message.success(`用户 ${result.user_id} 创建成功`)
        form.resetFields()
        setCreateOpen(false)
        await usersRequest.refresh()
      },
      onError: (error) => {
        message.error(getErrorText(error, '创建用户失败'))
      },
    },
  )

  const changeRole = async (userId: string, role: 'admin' | 'user') => {
    try {
      await trpc.admin.setRole.mutate({ accountId, userId, role })
      message.success(`用户 ${userId} 已设置为 ${role}`)
      await usersRequest.refresh()
    } catch (error) {
      message.error(getErrorText(error, '修改角色失败'))
    }
  }

  const removeUser = (userId: string) => {
    Modal.confirm({
      title: `确认移除用户 ${userId} ?`,
      content: '用户将被移除，相关 user key 立即失效。',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await trpc.admin.removeUser.mutate({ accountId, userId })
          message.success(`已移除 ${userId}`)
          await usersRequest.refresh()
        } catch (error) {
          message.error(getErrorText(error, '移除用户失败'))
        }
      },
    })
  }

  const regenerateKey = (userId: string) => {
    Modal.confirm({
      title: `确认重置用户 ${userId} 的 key ?`,
      content: '旧 key 会立刻失效，新 key 仅在当前操作结果中返回。',
      onOk: async () => {
        try {
          const result = await trpc.admin.regenerateKey.mutate({ accountId, userId })
          if (!result) {
            throw new Error('未返回新 key')
          }
          setStoredUserKey(accountId, userId, result.user_key)
          setSelectedUserKey(result.user_key)
          message.success(`用户 ${userId} key 已重置`)
        } catch (error) {
          message.error(getErrorText(error, '重置 key 失败'))
        }
      },
    })
  }

  const storedKeys = useMemo(() => getStoredUserKeysByAccount(accountId), [accountId, usersRequest.data])

  const dataSource = useMemo<AccountUserRow[]>(() => {
    return (usersRequest.data ?? []).map((user) => ({
      ...user,
      key: user.user_id,
      userKey: storedKeys[user.user_id] ?? '',
    }))
  }, [storedKeys, usersRequest.data])

  if (!canManage) {
    return (
      <Alert
        type="error"
        showIcon
        title="无权访问该 account"
        description={`当前会话仅能管理 account: ${session?.accountId || '(未设置)'}`}
      />
    )
  }

  return (
    <Flex vertical gap={16} className="w-full">
      <Card className="island-shell border-0">
        <Flex vertical gap={10} className="w-full">
          <Typography.Title level={3} className="!mb-0">
            用户管理 - {accountId}
          </Typography.Title>
          <Typography.Text type="secondary">
            支持用户注册、移除、角色调整（ROOT）和密钥重置。密钥列支持再次查看明文。
          </Typography.Text>

          <Alert
            showIcon
            type="warning"
            title="密钥展示策略：可重复查看"
            description="你选择了列表可再次查看明文 key。请确保页面仅在受信网络和设备中使用。"
          />

          <Space>
            <Button onClick={() => navigate({ to: '/admin/accounts' })}>返回账户列表</Button>
            <Button type="primary" onClick={() => setCreateOpen(true)}>
              注册用户
            </Button>
            <Button onClick={() => usersRequest.refresh()} loading={usersRequest.loading}>
              刷新
            </Button>
          </Space>
        </Flex>
      </Card>

      <Card className="island-shell border-0">
        <Table<AccountUserRow>
          rowKey="user_id"
          loading={usersRequest.loading}
          dataSource={dataSource}
          pagination={false}
          columns={[
            {
              title: 'User ID',
              dataIndex: 'user_id',
              key: 'user_id',
              render: (value: string) => <Typography.Text strong>{value}</Typography.Text>,
            },
            {
              title: '角色',
              dataIndex: 'role',
              key: 'role',
              width: 120,
              render: (role: string) => (
                <Tag color={role === 'admin' ? 'blue' : role === 'root' ? 'gold' : 'default'}>{role}</Tag>
              ),
            },
            {
              title: 'User Key',
              dataIndex: 'userKey',
              key: 'userKey',
              render: (value: string, record: AccountUserRow) => {
                if (!value) {
                  return <Typography.Text type="secondary">未保存</Typography.Text>
                }

                const visible = Boolean(keyVisibility[record.user_id])
                const display = visible ? value : `${value.slice(0, 4)}********${value.slice(-4)}`

                return (
                  <Space>
                    <Typography.Text code>{display}</Typography.Text>
                    <Button
                      type="link"
                      onClick={() => {
                        setKeyVisibility((prev) => ({
                          ...prev,
                          [record.user_id]: !prev[record.user_id],
                        }))
                      }}
                    >
                      {visible ? '隐藏' : '查看'}
                    </Button>
                    <Button
                      type="link"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(value)
                          message.success('已复制 user key')
                        } catch {
                          message.error('复制失败，请手动复制')
                        }
                      }}
                    >
                      复制
                    </Button>
                  </Space>
                )
              },
            },
            {
              title: '操作',
              key: 'actions',
              width: 340,
              render: (_, record: AccountUser) => (
                <Space>
                  <Button
                    type="link"
                    disabled={!isRoot || record.role === 'root'}
                    onClick={() => changeRole(record.user_id, record.role === 'admin' ? 'user' : 'admin')}
                  >
                    {record.role === 'admin' ? '降为 user' : '升为 admin'}
                  </Button>
                  <Button type="link" onClick={() => regenerateKey(record.user_id)}>
                    重置 Key
                  </Button>
                  <Button danger type="link" onClick={() => removeUser(record.user_id)}>
                    移除
                  </Button>
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <Modal
        title={`注册用户到 ${accountId}`}
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={() => form.submit()}
        okText="创建"
        confirmLoading={registerUserRequest.loading}
      >
        <Form<RegisterUserValues>
          form={form}
          layout="vertical"
          initialValues={{ userId: '', role: 'user' }}
          onFinish={(values) => registerUserRequest.run(values)}
        >
          <Form.Item
            label="user_id"
            name="userId"
            rules={[{ required: true, message: '请输入 user_id' }]}
          >
            <Input placeholder="例如 bob" />
          </Form.Item>

          <Form.Item label="role" name="role">
            <Select
              options={[
                { value: 'user', label: 'user' },
                { value: 'admin', label: 'admin' },
              ]}
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="新生成 User Key"
        open={Boolean(selectedUserKey)}
        onCancel={() => setSelectedUserKey('')}
        onOk={() => setSelectedUserKey('')}
        okText="关闭"
      >
        <Flex vertical gap={10} className="w-full">
          <Alert
            type="warning"
            showIcon
            title="请立即妥善分发"
            description="该 key 已写入本地存储并可在列表查看，请注意环境安全。"
          />
          <Input.Password value={selectedUserKey} readOnly />
        </Flex>
      </Modal>
    </Flex>
  )
}
