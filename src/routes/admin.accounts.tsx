import { useMemo, useState } from 'react'
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Flex,
  Form,
  Input,
  Modal,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
  message,
} from 'antd'
import { Outlet, createFileRoute, useLocation, useNavigate } from '@tanstack/react-router'
import { useRequest } from 'ahooks'
import { useAdminRuntime } from '@/features/admin/admin-runtime'
import { getErrorText, trpc } from '@/lib/trpcClient'

interface AccountSummary {
  account_id: string
  created_at?: string
  user_count?: number
}

interface AccountFormValues {
  accountId: string
  adminUserId: string
  isolateUserScopeByAgent: boolean
  isolateAgentScopeByUser: boolean
}

interface UserCredentialRow {
  account_id: string
  user_id: string
  role: 'root' | 'admin' | 'user'
  user_key: string
  has_key: boolean
  updated_at: string
}

export const Route = createFileRoute('/admin/accounts')({
  component: AdminAccountsPage,
})

function AdminAccountsPage() {
  const { session } = useAdminRuntime()
  const navigate = useNavigate()
  const location = useLocation()
  const [form] = Form.useForm<AccountFormValues>()
  const [createOpen, setCreateOpen] = useState(false)
  const [newAdminKey, setNewAdminKey] = useState('')
  const [showAdminKey, setShowAdminKey] = useState(false)

  const isRoot = session?.role === 'root'

  const accountsRequest = useRequest(
    async () => {
      if (!session) {
        return [] as AccountSummary[]
      }

      if (isRoot) {
        return await trpc.admin.listAccounts.query()
      }

      if (session.accountId) {
        return [{ account_id: session.accountId }] as AccountSummary[]
      }

      return [] as AccountSummary[]
    },
    {
      refreshDeps: [session?.role, session?.accountId],
    },
  )

  const userCredentialsRequest = useRequest(
    async () => {
      if (!isRoot) {
        return [] as UserCredentialRow[]
      }
      return await trpc.admin.listUserCredentials.query()
    },
    {
      refreshDeps: [isRoot],
    },
  )

  const createAccountRequest = useRequest(
    async (values: AccountFormValues) => {
      return trpc.admin.createAccount.mutate({
        accountId: values.accountId.trim(),
        adminUserId: values.adminUserId.trim(),
        isolateUserScopeByAgent: values.isolateUserScopeByAgent,
        isolateAgentScopeByUser: values.isolateAgentScopeByUser,
      })
    },
    {
      manual: true,
      onSuccess: async (result) => {
        if (!result) {
          return
        }
        message.success(`已创建 account: ${result.account_id}`)
        setNewAdminKey(result.user_key)
        setShowAdminKey(false)
        setCreateOpen(false)
        form.resetFields()
        await accountsRequest.refresh()
      },
      onError: (error) => {
        message.error(getErrorText(error, '创建 account 失败'))
      },
    },
  )

  const deleteAccount = async (accountId: string) => {
    Modal.confirm({
      title: `确认删除 account: ${accountId} ?`,
      content: '该操作不可撤销，会删除该租户的全部关联数据。',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await trpc.admin.deleteAccount.mutate({ accountId })
          message.success(`已删除 ${accountId}`)
          await accountsRequest.refresh()
        } catch (error) {
          message.error(getErrorText(error, '删除 account 失败'))
        }
      },
    })
  }

  const dataSource = useMemo(() => {
    return (accountsRequest.data ?? []).map((item) => ({ ...item, key: item.account_id }))
  }, [accountsRequest.data])

  const isUsersSubRoute = /^\/admin\/accounts\/[^/]+\/users\/?$/.test(location.pathname)

  if (isUsersSubRoute) {
    return <Outlet />
  }

  return (
    <Flex vertical gap={16} className="w-full">
      <Card className="island-shell border-0">
        <Flex vertical gap={10} className="w-full">
          <Typography.Title level={3} className="!mb-0">
            Account 管理
          </Typography.Title>
          <Typography.Text type="secondary">
            ROOT 可创建/删除 account；ADMIN 仅能管理自己所属 account 的用户。
          </Typography.Text>

          {session?.role !== 'root' ? (
            <Alert
              type="info"
              showIcon
              title="当前为 ADMIN 权限"
              description={
                session?.accountId
                  ? `仅展示并管理 account：${session.accountId}`
                  : '当前会话未配置默认 account_id，无法进入用户管理。'
              }
            />
          ) : null}

          <Space>
            <Button type="primary" onClick={() => setCreateOpen(true)} disabled={!isRoot}>
              创建 Account
            </Button>
            <Button onClick={() => accountsRequest.refresh()} loading={accountsRequest.loading}>
              刷新
            </Button>
          </Space>
        </Flex>
      </Card>

      <Card className="island-shell border-0">
        <Table
          rowKey="account_id"
          loading={accountsRequest.loading}
          dataSource={dataSource}
          pagination={false}
          locale={{ emptyText: '暂无 account 数据' }}
          columns={[
            {
              title: 'Account ID',
              dataIndex: 'account_id',
              key: 'account_id',
              render: (value: string) => <Typography.Text strong>{value}</Typography.Text>,
            },
            {
              title: '创建时间',
              dataIndex: 'created_at',
              key: 'created_at',
              render: (value: string | undefined) => value ?? '-',
            },
            {
              title: '用户数',
              dataIndex: 'user_count',
              key: 'user_count',
              width: 120,
              render: (value: number | undefined) => value ?? '-',
            },
            {
              title: '操作',
              key: 'actions',
              width: 320,
              render: (_, record: AccountSummary) => (
                <Space>
                  <Button
                    type="link"
                    onClick={() => {
                      navigate({
                        to: '/admin/accounts/$accountId/users',
                        params: { accountId: record.account_id },
                      })
                    }}
                  >
                    用户管理
                  </Button>
                  <Tag color="blue">可管理</Tag>
                  <Button
                    danger
                    type="link"
                    disabled={!isRoot}
                    onClick={() => deleteAccount(record.account_id)}
                  >
                    删除
                  </Button>
                </Space>
              ),
            },
          ]}
        />
      </Card>

      {isRoot ? (
        <Card className="island-shell border-0">
          <Flex vertical gap={12} className="w-full">
            <Flex align="center" justify="space-between">
              <Typography.Title level={4} className="!mb-0">
                全量用户凭据
              </Typography.Title>
              <Button
                onClick={() => userCredentialsRequest.refresh()}
                loading={userCredentialsRequest.loading}
              >
                刷新凭据
              </Button>
            </Flex>

            <Alert
              showIcon
              type="warning"
              title="敏感信息"
              description="该表展示 account_id / user_id / user_key，请仅在受信环境下查看。"
            />

            <Table<UserCredentialRow>
              rowKey={(record) => `${record.account_id}:${record.user_id}`}
              loading={userCredentialsRequest.loading}
              dataSource={userCredentialsRequest.data ?? []}
              pagination={{ pageSize: 10 }}
              locale={{ emptyText: '暂无可展示的凭据数据' }}
              columns={[
                { title: 'account_id', dataIndex: 'account_id', key: 'account_id', width: 180 },
                { title: 'user_id', dataIndex: 'user_id', key: 'user_id', width: 180 },
                {
                  title: 'role',
                  dataIndex: 'role',
                  key: 'role',
                  width: 120,
                  render: (value: UserCredentialRow['role']) => (
                    <Tag color={value === 'root' ? 'gold' : value === 'admin' ? 'blue' : 'default'}>
                      {value}
                    </Tag>
                  ),
                },
                {
                  title: 'user_key',
                  dataIndex: 'user_key',
                  key: 'user_key',
                  render: (value: string, record: UserCredentialRow) => {
                    if (!record.has_key) {
                      return <Typography.Text type="secondary">未记录</Typography.Text>
                    }
                    return <Typography.Text code>{value}</Typography.Text>
                  },
                },
                {
                  title: 'updated_at',
                  dataIndex: 'updated_at',
                  key: 'updated_at',
                  width: 220,
                  render: (value: string) => value || '-',
                },
              ]}
            />

            <Descriptions size="small" column={1} bordered>
              <Descriptions.Item label="说明">
                user_key 由本系统在 create_account/register_user/regenerate_key 时写入本地台账。
              </Descriptions.Item>
            </Descriptions>
          </Flex>
        </Card>
      ) : null}

      <Modal
        title="创建 Account"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={() => form.submit()}
        okText="创建"
        confirmLoading={createAccountRequest.loading}
      >
        <Form<AccountFormValues>
          form={form}
          layout="vertical"
          initialValues={{
            accountId: '',
            adminUserId: '',
            isolateUserScopeByAgent: false,
            isolateAgentScopeByUser: false,
          }}
          onFinish={(values) => createAccountRequest.run(values)}
        >
          <Form.Item
            label="account_id"
            name="accountId"
            rules={[{ required: true, message: '请输入 account_id' }]}
          >
            <Input placeholder="例如 acme" />
          </Form.Item>

          <Form.Item
            label="admin_user_id"
            name="adminUserId"
            rules={[{ required: true, message: '请输入首个 admin 用户 ID' }]}
          >
            <Input placeholder="例如 alice" />
          </Form.Item>

          <Card size="small" title="高级选项（Namespace Policy）">
            <Form.Item
              label="isolate_user_scope_by_agent"
              name="isolateUserScopeByAgent"
              valuePropName="checked"
              className="mb-2"
            >
              <Switch />
            </Form.Item>
            <Form.Item
              label="isolate_agent_scope_by_user"
              name="isolateAgentScopeByUser"
              valuePropName="checked"
              className="mb-0"
            >
              <Switch />
            </Form.Item>
          </Card>
        </Form>
      </Modal>

      <Modal
        title="首个管理员 User Key"
        open={Boolean(newAdminKey)}
        onCancel={() => setNewAdminKey('')}
        onOk={() => setNewAdminKey('')}
        okText="我已保存"
      >
        <Flex vertical gap={10} className="w-full">
          <Alert
            showIcon
            type="warning"
            title="敏感信息"
            description="该 key 可直接访问租户管理能力，请仅在受信环境分发。"
          />
          <Input.Password
            value={newAdminKey}
            readOnly
            visibilityToggle={{ visible: showAdminKey, onVisibleChange: setShowAdminKey }}
          />
        </Flex>
      </Modal>
    </Flex>
  )
}
