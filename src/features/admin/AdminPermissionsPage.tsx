import { useEffect, useMemo, useState } from 'react'
import {
  Alert,
  AutoComplete,
  Button,
  Card,
  Flex,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
  message,
} from 'antd'
import {
  CheckCircle2,
  Dot,
  Minus,
  Search,
} from 'lucide-react'
import { useAdminRuntime } from '@/features/admin/admin-runtime'
import { type AccountUser, type UserCredentialRow, useTenantUserStore } from '@/features/admin/tenantUserStore'
import { getErrorText, trpc } from '@/lib/trpcClient'

interface UserRow extends AccountUser {
  key: string
  email: string
  status: '有效' | '已重置'
  storedKey: string
}

interface RegisterUserValues {
  accountId: string
  userId: string
  role: 'admin' | 'user'
}

interface CreateAccountValues {
  accountId: string
  adminUserId: string
  isolateUserScopeByAgent: boolean
  isolateAgentScopeByUser: boolean
}

const ROLE_MATRIX = [
  { key: 'm-1', permission: '工作区管理', root: true, admin: true, user: false, remark: '本工作区' },
  { key: 'm-2', permission: '用户管理 (增删改)', root: true, admin: true, user: false, remark: '本工作区' },
  { key: 'm-3', permission: 'Key 管理与重置', root: true, admin: true, user: true, remark: 'USER 仅可重置自己的 Key' },
  { key: 'm-4', permission: '知识库访问与问答', root: true, admin: true, user: true, remark: '受限' },
  { key: 'm-5', permission: '系统集成配置', root: true, admin: false, user: false, remark: 'ROOT 独享操作' },
]

export function AdminPermissionsPage() {
  const { session } = useAdminRuntime()
  const accounts = useTenantUserStore((state) => state.accounts)
  const usersByAccount = useTenantUserStore((state) => state.usersByAccount)
  const credentials = useTenantUserStore((state) => state.credentials)
  const selectedAccountId = useTenantUserStore((state) => state.selectedAccountId)
  const selectedUserId = useTenantUserStore((state) => state.selectedUserId)
  const tenantLoading = useTenantUserStore((state) => state.loading)
  const tenantError = useTenantUserStore((state) => state.error)
  const hydrateTenantUsers = useTenantUserStore((state) => state.hydrate)
  const setSelectedAccount = useTenantUserStore((state) => state.setSelectedAccount)
  const selectTenantUser = useTenantUserStore((state) => state.selectTenantUser)
  const [userKeyword, setUserKeyword] = useState('')
  const [showCreateUserModal, setShowCreateUserModal] = useState(false)
  const [showCreateAccountModal, setShowCreateAccountModal] = useState(false)
  const [showRoleModal, setShowRoleModal] = useState(false)
  const [createUserForm] = Form.useForm<RegisterUserValues>()
  const [createAccountForm] = Form.useForm<CreateAccountValues>()
  const [keyModalValue, setKeyModalValue] = useState('')
  const [keyVisibility, setKeyVisibility] = useState<Record<string, boolean>>({})
  const [selectedRoleUser, setSelectedRoleUser] = useState<string>('')
  const [selectedRoleValue, setSelectedRoleValue] = useState<'admin' | 'user'>('user')
  const [createUserLoading, setCreateUserLoading] = useState(false)
  const [createAccountLoading, setCreateAccountLoading] = useState(false)
  const [roleLoading, setRoleLoading] = useState(false)

  const usersDataSource = useMemo(() => {
    const registryMap = new Map<string, UserCredentialRow>()
    for (const row of credentials ?? []) {
      if (row.account_id !== selectedAccountId) {
        continue
      }
      registryMap.set(row.user_id, row)
    }

    const rows = (usersByAccount[selectedAccountId] ?? []).map((item) => ({
      credential: registryMap.get(item.user_id),
      key: item.user_id,
      ...item,
      email: `${item.user_id}@${selectedAccountId || 'account'}.local`,
      status: '有效' as const,
      storedKey: registryMap.get(item.user_id)?.user_key || '',
    }))

    return rows.filter((row) => {
      const matchKeyword =
        !userKeyword ||
        row.user_id.toLowerCase().includes(userKeyword.toLowerCase()) ||
        row.email.toLowerCase().includes(userKeyword.toLowerCase())
      return matchKeyword
    })
  }, [credentials, selectedAccountId, userKeyword, usersByAccount])

  const currentAccountSummary = useMemo(() => {
    if (!selectedAccountId) {
      return null
    }
    return accounts.find((item) => item.account_id === selectedAccountId) ?? null
  }, [accounts, selectedAccountId])

  const currentAdminUser = useMemo(() => {
    const list = usersByAccount[selectedAccountId] ?? []
    return list.find((item) => item.role === 'admin')?.user_id ?? '-'
  }, [selectedAccountId, usersByAccount])

  useEffect(() => {
    if (session?.role !== 'root') {
      return
    }
    void hydrateTenantUsers()
  }, [hydrateTenantUsers, session?.role])

  const reloadTenantUsers = async () => {
    await hydrateTenantUsers()
  }

  const resolveAccountId = (value: string | undefined) => value?.trim() ?? ''

  const openCreateUserModal = () => {
    createUserForm.setFieldsValue({
      accountId: selectedAccountId || '',
      userId: '',
      role: 'user',
    })
    setShowCreateUserModal(true)
  }

  const registerUser = async (values: RegisterUserValues) => {
    const accountId = resolveAccountId(values.accountId)
    if (!accountId) {
      message.error('请输入 account_id')
      return
    }

    setCreateUserLoading(true)
    try {
      const result = await trpc.admin.registerUser.mutate({
        accountId,
        userId: values.userId.trim(),
        role: values.role,
      })
      if (!result) {
        return
      }
      setKeyModalValue(result.user_key)
      message.success(`用户 ${result.user_id} 新增成功`)
      setShowCreateUserModal(false)
      createUserForm.resetFields()
      await reloadTenantUsers()
    } catch (error) {
      message.error(getErrorText(error, '新增用户失败'))
    } finally {
      setCreateUserLoading(false)
    }
  }

  const createAccount = async (values: CreateAccountValues) => {
    setCreateAccountLoading(true)
    try {
      const result = await trpc.admin.createAccount.mutate({
        accountId: values.accountId.trim(),
        adminUserId: values.adminUserId.trim(),
        isolateUserScopeByAgent: values.isolateUserScopeByAgent,
        isolateAgentScopeByUser: values.isolateAgentScopeByUser,
      })
      if (!result) {
        return
      }
      setKeyModalValue(result.user_key)
      message.success(`工作区 ${result.account_id} 创建成功`)
      setShowCreateAccountModal(false)
      createAccountForm.resetFields()
      await reloadTenantUsers()
    } catch (error) {
      message.error(getErrorText(error, '新增工作区失败'))
    } finally {
      setCreateAccountLoading(false)
    }
  }

  const mutateRole = async (userId: string, role: 'admin' | 'user') => {
    if (!selectedAccountId) {
      message.error('请先选择工作区')
      return
    }
    try {
      await trpc.admin.setRole.mutate({
        accountId: selectedAccountId,
        userId,
        role,
      })
      message.success(`用户 ${userId} 已设置为 ${role}`)
      await reloadTenantUsers()
    } catch (error) {
      message.error(getErrorText(error, '设置角色失败'))
    }
  }

  const openRoleModal = (userId: string, role: UserRow['role']) => {
    if (role === 'root') {
      return
    }
    setSelectedRoleUser(userId)
    setSelectedRoleValue(role === 'admin' ? 'admin' : 'user')
    setShowRoleModal(true)
  }

  const submitRoleChange = async () => {
    if (!selectedRoleUser) {
      return
    }
    setRoleLoading(true)
    try {
      await mutateRole(selectedRoleUser, selectedRoleValue)
      setShowRoleModal(false)
    } finally {
      setRoleLoading(false)
    }
  }

  const mutateRegenerateKey = (userId: string) => {
    if (!selectedAccountId) {
      message.error('请先选择工作区')
      return
    }
    Modal.confirm({
      title: `确认重置 ${userId} 的 key？`,
      content: '旧 key 会立即失效，新 key 仅在当前操作结果中展示。',
      onOk: async () => {
        try {
          const result = await trpc.admin.regenerateKey.mutate({
            accountId: selectedAccountId,
            userId,
          })
          if (!result) {
            throw new Error('未返回新 key')
          }
          setKeyModalValue(result.user_key)
          message.success(`用户 ${userId} key 已重置`)
          await reloadTenantUsers()
        } catch (error) {
          message.error(getErrorText(error, '重置 key 失败'))
        }
      },
    })
  }

  const mutateRemoveUser = (userId: string) => {
    if (!selectedAccountId) {
      message.error('请先选择工作区')
      return
    }
    Modal.confirm({
      title: `确认移除用户 ${userId}？`,
      content: '用户被移除后，对应 key 将立刻失效。',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await trpc.admin.removeUser.mutate({ accountId: selectedAccountId, userId })
          message.success(`用户 ${userId} 已移除`)
          if (selectedUserId === userId) {
            const remainUsers = (usersByAccount[selectedAccountId] ?? []).filter(
              (item) => item.user_id !== userId,
            )
            const nextUser = remainUsers[0]?.user_id
            if (nextUser) {
              selectTenantUser(selectedAccountId, nextUser)
            }
          }
          await reloadTenantUsers()
        } catch (error) {
          message.error(getErrorText(error, '移除用户失败'))
        }
      },
    })
  }

  const renderMatrixCell = (allowed: boolean) => {
    if (allowed) {
      return <CheckCircle2 size={16} className="admin-icon-ok" />
    }
    return <Minus size={16} className="admin-icon-na" />
  }

  return (
    <main className="admin-page h-full w-full overflow-y-auto px-4 py-6">
      <Flex vertical gap={16} className="w-full">
        <section className="admin-overview-grid">
          <Card className="admin-lite-card">
            <Typography.Text className="admin-lite-kicker">工作区概览</Typography.Text>
            <Typography.Title level={3} className="!mb-1">
              {currentAccountSummary?.account_id ?? selectedAccountId ?? '-'}
            </Typography.Title>
            <Typography.Text type="secondary">
              创建于 {currentAccountSummary?.created_at ?? '-'} · 用户数 {currentAccountSummary?.user_count ?? '-'}
            </Typography.Text>
          </Card>

          <Card className="admin-lite-card">
            <Typography.Text className="admin-lite-kicker">当前管理员</Typography.Text>
            <Typography.Title level={4} className="!mb-1">
              {currentAdminUser}
            </Typography.Title>
            <Typography.Text type="secondary">角色来源：{session?.role?.toUpperCase() ?? '-'}</Typography.Text>
          </Card>

          <Card className="admin-lite-card">
            <Typography.Text className="admin-lite-kicker">隔离策略</Typography.Text>
            <Typography.Title level={4} className="!mb-1">
              Strict Isolation
            </Typography.Title>
            <Tag color="blue">禁止跨项目资源共享</Tag>
          </Card>

          <Card className="admin-lite-card">
            <Typography.Text className="admin-lite-kicker">认证模式</Typography.Text>
            <Typography.Title level={4} className="!mb-1">
              RBAC + API_KEY
            </Typography.Title>
            <Tag color="green">动态同步已开启</Tag>
          </Card>
        </section>

        <Card className="admin-block-card">
          <Flex vertical gap={14}>
            <Flex align="center" justify="space-between" wrap="wrap" gap={8}>
              <Space size={8} wrap>
                <Typography.Title level={3} className="!mb-0">
                  工作区管理
                </Typography.Title>
              </Space>

              <Space wrap>
                <span>选择工作区: </span>
                <Select
                  className="admin-account-select"
                  placeholder="选择工作区"
                  value={selectedAccountId || undefined}
                  onChange={(value) => setSelectedAccount(value)}
                  options={accounts.map((item) => ({
                    value: item.account_id,
                    label: item.account_id,
                  }))}
                  loading={tenantLoading}
                />
                <Button type="primary" onClick={openCreateUserModal}>
                  新增用户
                </Button>
                <Button
                  type="primary"
                  onClick={() => {
                    createAccountForm.setFieldsValue({
                      accountId: '',
                      adminUserId: '',
                      isolateUserScopeByAgent: false,
                      isolateAgentScopeByUser: false,
                    })
                    setShowCreateAccountModal(true)
                  }}
                  disabled={session?.role !== 'root'}
                >
                  新增工作区
                </Button>
              </Space>
            </Flex>

            {tenantError ? <Alert type="error" showIcon message={tenantError} /> : null}

            <Flex wrap="wrap" gap={10}>
              <Input
                allowClear
                placeholder="搜索成员..."
                prefix={<Search size={16} />}
                value={userKeyword}
                onChange={(event) => setUserKeyword(event.target.value)}
                className="admin-user-search"
              />
            </Flex>

            <Table<UserRow>
              rowKey="user_id"
              loading={tenantLoading}
              dataSource={usersDataSource}
              pagination={{ pageSize: 8, showSizeChanger: false }}
              locale={{ emptyText: selectedAccountId ? '暂无成员数据' : '请先选择工作区' }}
              columns={[
                {
                  title: '用户名',
                  dataIndex: 'user_id',
                  key: 'user_id',
                  render: (_, record) => (
                    <div>
                      <Typography.Text strong>{record.user_id}</Typography.Text>
                    </div>
                  ),
                },
                {
                  title: '角色',
                  dataIndex: 'role',
                  key: 'role',
                  width: 120,
                  render: (role: UserRow['role']) => (
                    <Tag color={role === 'root' ? 'gold' : role === 'admin' ? 'blue' : 'default'}>
                      {role.toUpperCase()}
                    </Tag>
                  ),
                },
                {
                  title: '状态',
                  dataIndex: 'status',
                  key: 'status',
                  width: 110,
                  render: (status: UserRow['status']) => (
                    <span className={status === '有效' ? 'admin-status-ok' : 'admin-status-warn'}>
                      <Dot size={18} />
                      {status}
                    </span>
                  ),
                },
                {
                  title: 'User Key',
                  dataIndex: 'storedKey',
                  key: 'storedKey',
                  render: (value: string, record) => {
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
                          onClick={() =>
                            setKeyVisibility((prev) => ({
                              ...prev,
                              [record.user_id]: !prev[record.user_id],
                            }))
                          }
                        >
                          {visible ? '隐藏' : '查看'}
                        </Button>
                      </Space>
                    )
                  },
                },
                {
                  title: '操作',
                  key: 'actions',
                  width: 310,
                  render: (_, record) => (
                    <Space size={0} wrap>
                      <Button
                        type="link"
                        disabled={record.role === 'root'}
                        onClick={() => openRoleModal(record.user_id, record.role)}
                      >
                        修改角色
                      </Button>
                      <Button type="link" onClick={() => mutateRegenerateKey(record.user_id)}>
                        重置 Key
                      </Button>
                      <Button
                        type="link"
                        danger
                        disabled={record.role === 'root'}
                        onClick={() => mutateRemoveUser(record.user_id)}
                      >
                        移除
                      </Button>
                    </Space>
                  ),
                },
              ]}
            />
          </Flex>
        </Card>

        <Card className="admin-block-card">
          <Typography.Title level={4}>角色权限矩阵</Typography.Title>
          <Typography.Paragraph type="secondary">
            定义全局权限模型与当前工作区行为边界（只读示例）。
          </Typography.Paragraph>
          <Table
            rowKey="key"
            pagination={false}
            dataSource={ROLE_MATRIX}
            columns={[
              { title: '操作权限', dataIndex: 'permission', key: 'permission' },
              { title: 'ROOT', dataIndex: 'root', key: 'root', width: 100, render: renderMatrixCell },
              { title: 'ADMIN', dataIndex: 'admin', key: 'admin', width: 100, render: renderMatrixCell },
              { title: 'USER', dataIndex: 'user', key: 'user', width: 100, render: renderMatrixCell },
              {
                title: '备注',
                dataIndex: 'remark',
                key: 'remark',
                render: (text: string) => <Typography.Text type="secondary">{text}</Typography.Text>,
              },
            ]}
          />
        </Card>

      </Flex>

      <Modal
        title="新增用户"
        open={showCreateUserModal}
        onCancel={() => setShowCreateUserModal(false)}
        onOk={() => createUserForm.submit()}
        okText="确定新增"
        confirmLoading={createUserLoading}
      >
        <Form<RegisterUserValues>
          layout="vertical"
          form={createUserForm}
          initialValues={{ accountId: selectedAccountId || '', userId: '', role: 'user' }}
          onFinish={registerUser}
        >
          <Form.Item
            label="ACCOUNT ID"
            name="accountId"
            rules={[{ required: true, message: '请输入或选择 account_id' }]}
          >
            <AutoComplete
              allowClear
              placeholder="输入或选择 account_id"
              filterOption={(inputValue, option) =>
                String(option?.value ?? '')
                  .toLowerCase()
                  .includes(inputValue.toLowerCase())
              }
              options={accounts.map((item) => ({
                value: item.account_id,
              }))}
            />
          </Form.Item>
          <Form.Item label="USER ID" name="userId" rules={[{ required: true, message: '请输入 user_id' }]}>
            <Input placeholder="例如：charlie" />
          </Form.Item>
          <Form.Item label="角色分派" name="role">
            <Select
              options={[
                { value: 'user', label: 'USER (默认权限)' },
                { value: 'admin', label: 'ADMIN (管理权限)' },
              ]}
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="新增工作区"
        open={showCreateAccountModal}
        onCancel={() => setShowCreateAccountModal(false)}
        onOk={() => createAccountForm.submit()}
        okText="确定新增"
        confirmLoading={createAccountLoading}
      >
        <Form<CreateAccountValues>
          layout="vertical"
          form={createAccountForm}
          initialValues={{
            accountId: '',
            adminUserId: '',
            isolateUserScopeByAgent: false,
            isolateAgentScopeByUser: false,
          }}
          onFinish={createAccount}
        >
          <Form.Item label="ACCOUNT ID" name="accountId" rules={[{ required: true, message: '请输入 account_id' }]}>
            <Input placeholder="例如：acme" />
          </Form.Item>
          <Form.Item
            label="ADMIN USER ID"
            name="adminUserId"
            rules={[{ required: true, message: '请输入 admin_user_id' }]}
          >
            <Input placeholder="例如：alice" />
          </Form.Item>
          <Form.Item
            label="isolate_user_scope_by_agent"
            name="isolateUserScopeByAgent"
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>
          <Form.Item
            label="isolate_agent_scope_by_user"
            name="isolateAgentScopeByUser"
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="修改角色"
        open={showRoleModal}
        onCancel={() => setShowRoleModal(false)}
        onOk={submitRoleChange}
        okText="确认修改"
        confirmLoading={roleLoading}
      >
        <Form layout="vertical">
          <Form.Item label="用户">
            <Input value={selectedRoleUser} readOnly />
          </Form.Item>
          <Form.Item label="目标角色">
            <Select
              value={selectedRoleValue}
              onChange={(value) => setSelectedRoleValue(value)}
              options={[
                { value: 'user', label: 'USER (默认权限)' },
                { value: 'admin', label: 'ADMIN (管理权限)' },
              ]}
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal title="新生成 User Key" open={Boolean(keyModalValue)} onCancel={() => setKeyModalValue('')} onOk={() => setKeyModalValue('')} okText="关闭">
        <Flex vertical gap={8}>
          <Alert type="warning" showIcon message="请立即妥善保存并分发该 key" />
          <Input.Password readOnly value={keyModalValue} />
        </Flex>
      </Modal>
    </main>
  )
}
