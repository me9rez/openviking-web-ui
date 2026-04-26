import { useMemo } from 'react'
import {
  Alert,
  Button,
  Card,
  Collapse,
  Descriptions,
  Flex,
  Form,
  InputNumber,
  Row,
  Col,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
  message,
} from 'antd'
import { Navigate, createFileRoute } from '@tanstack/react-router'
import { useRequest } from 'ahooks'
import { useAdminRuntime } from '@/features/admin/admin-runtime'
import { getErrorText, trpc } from '@/lib/trpcClient'

interface WaitFormValues {
  timeout?: number
}

interface QueueRow {
  key: string
  name: string
  processed: number
  requeue_count: number
  error_count: number
  errors: string[]
}

export const Route = createFileRoute('/system')({
  component: SystemPage,
})

function SystemPage() {
  const { session } = useAdminRuntime()
  const [waitForm] = Form.useForm<WaitFormValues>()

  const healthRequest = useRequest(
    async () => (session ? trpc.system.health.query() : null),
    { refreshDeps: [session] },
  )
  const readyRequest = useRequest(
    async () => (session ? trpc.system.ready.query() : null),
    { refreshDeps: [session] },
  )
  const debugHealthRequest = useRequest(
    async () => (session ? trpc.system.debugHealth.query() : null),
    { refreshDeps: [session] },
  )
  const systemStatusRequest = useRequest(
    async () => (session ? trpc.system.status.query() : null),
    { refreshDeps: [session] },
  )
  const observerSystemRequest = useRequest(
    async () => (session ? trpc.system.observer.query() : null),
    { refreshDeps: [session] },
  )

  const waitRequest = useRequest(
    async (timeout?: number) => {
      if (!session) {
        return null
      }
      return trpc.system.waitProcessed.mutate({ timeout })
    },
    {
      manual: true,
      onSuccess: () => {
        message.success('后台异步队列状态已更新')
      },
      onError: (error) => {
        message.error(getErrorText(error, '请求失败'))
      },
    },
  )

  const refreshAll = async () => {
    await Promise.all([
      healthRequest.refresh(),
      readyRequest.refresh(),
      debugHealthRequest.refresh(),
      systemStatusRequest.refresh(),
      observerSystemRequest.refresh(),
    ])
    message.success('系统信息已刷新')
  }

  const componentEntries = useMemo(() => {
    const components = observerSystemRequest.data?.components ?? {}
    return Object.entries(components)
  }, [observerSystemRequest.data])

  const observerStats = useMemo(() => {
    const total = componentEntries.length
    const healthy = componentEntries.filter(([, component]) => component.is_healthy).length
    const withErrors = componentEntries.filter(([, component]) => component.has_errors).length
    return {
      total,
      healthy,
      unhealthy: total - healthy,
      withErrors,
    }
  }, [componentEntries])

  const readyChecks = useMemo(() => {
    return Object.entries(readyRequest.data?.checks ?? {})
  }, [readyRequest.data])

  const waitRows = useMemo<QueueRow[]>(() => {
    const result = waitRequest.data
    if (!result) {
      return []
    }
    return Object.entries(result).map(([name, queue]) => ({
      key: name,
      name,
      ...queue,
    }))
  }, [waitRequest.data])

  if (!session) {
    return <Navigate to="/login" />
  }

  if (session.role !== 'root') {
    return <Navigate to="/knowledge-base" />
  }

  return (
    <main className="h-full w-full overflow-y-auto px-4 py-6">
      <div className="grid w-full grid-cols-1 gap-4 xl:grid-cols-12">
        <Card className="island-shell border-0 xl:col-span-12">
          <Flex vertical gap={12}>
            <Space size={8} wrap>
              <Tag color={session.role === 'root' ? 'gold' : 'blue'}>{session.role.toUpperCase()}</Tag>
              {session.accountId ? <Tag>{session.accountId}</Tag> : null}
            </Space>
            <Typography.Title level={3} className="!mb-0">
              System 监控
            </Typography.Title>
            <Typography.Text type="secondary">
              覆盖 health、ready、system status、observer system、debug health 和 wait processed。
            </Typography.Text>
            <Space>
              <Button
                onClick={refreshAll}
                loading={
                  healthRequest.loading ||
                  readyRequest.loading ||
                  debugHealthRequest.loading ||
                  systemStatusRequest.loading ||
                  observerSystemRequest.loading
                }
              >
                刷新全部
              </Button>
            </Space>
          </Flex>
        </Card>

        <Card title="Quick Health" className="island-shell border-0 xl:col-span-6">
          <Flex vertical gap={12}>
            <Space>
              <Button onClick={() => healthRequest.refresh()} loading={healthRequest.loading}>
                刷新 Health
              </Button>
              <Button onClick={() => readyRequest.refresh()} loading={readyRequest.loading}>
                刷新 Ready
              </Button>
              <Button onClick={() => debugHealthRequest.refresh()} loading={debugHealthRequest.loading}>
                刷新 Debug Health
              </Button>
            </Space>
            <Descriptions bordered size="small" column={1}>
              <Descriptions.Item label="health">
                {healthRequest.data
                  ? `${healthRequest.data.status} | healthy=${String(healthRequest.data.healthy)} | version=${healthRequest.data.version ?? '-'}`
                  : '-'}
              </Descriptions.Item>
              <Descriptions.Item label="ready">
                {readyRequest.data
                  ? `${readyRequest.data.status} | checks=${Object.keys(readyRequest.data.checks).length}`
                  : '-'}
              </Descriptions.Item>
              <Descriptions.Item label="debug/health">
                {debugHealthRequest.data ? String(debugHealthRequest.data.healthy) : '-'}
              </Descriptions.Item>
            </Descriptions>
            {readyChecks.length ? (
              <Space wrap>
                {readyChecks.map(([name, value]) => (
                  <Tag key={name} color={value === 'ok' ? 'green' : 'default'}>
                    {name}: {value}
                  </Tag>
                ))}
              </Space>
            ) : null}
          </Flex>
        </Card>

        <Card title="System Status" className="island-shell border-0 xl:col-span-6">
          <Flex vertical gap={12}>
            <Button onClick={() => systemStatusRequest.refresh()} loading={systemStatusRequest.loading}>
              刷新状态
            </Button>
            <Descriptions bordered size="small" column={1}>
              <Descriptions.Item label="initialized">
                {systemStatusRequest.data ? String(systemStatusRequest.data.initialized) : '-'}
              </Descriptions.Item>
              <Descriptions.Item label="user">{systemStatusRequest.data?.user ?? '-'}</Descriptions.Item>
            </Descriptions>
          </Flex>
        </Card>

        <Card title="Observer System" className="island-shell border-0 xl:col-span-12">
          <Flex vertical gap={12}>
            <Button onClick={() => observerSystemRequest.refresh()} loading={observerSystemRequest.loading}>
              刷新 Observer
            </Button>
            <Alert
              showIcon
              type={observerSystemRequest.data?.is_healthy ? 'success' : 'warning'}
              message={`整体健康: ${observerSystemRequest.data ? String(observerSystemRequest.data.is_healthy) : '-'}`}
              description={
                observerSystemRequest.data?.errors?.length
                  ? observerSystemRequest.data.errors.join('\n')
                  : '无错误信息'
              }
            />
            <Row gutter={[12, 12]}>
              <Col xs={12} md={6}>
                <Card size="small">
                  <Statistic title="组件总数" value={observerStats.total} />
                </Card>
              </Col>
              <Col xs={12} md={6}>
                <Card size="small">
                  <Statistic title="健康组件" value={observerStats.healthy} valueStyle={{ color: '#3f8600' }} />
                </Card>
              </Col>
              <Col xs={12} md={6}>
                <Card size="small">
                  <Statistic title="不健康组件" value={observerStats.unhealthy} valueStyle={{ color: '#cf1322' }} />
                </Card>
              </Col>
              <Col xs={12} md={6}>
                <Card size="small">
                  <Statistic title="含错误组件" value={observerStats.withErrors} valueStyle={{ color: '#cf1322' }} />
                </Card>
              </Col>
            </Row>

            <Collapse
              items={componentEntries.map(([name, component]) => ({
                key: name,
                label: (
                  <Space>
                    <Typography.Text strong>{name}</Typography.Text>
                    <Tag color={component.is_healthy ? 'green' : 'red'}>
                      {component.is_healthy ? 'HEALTHY' : 'UNHEALTHY'}
                    </Tag>
                    <Tag color={component.has_errors ? 'red' : 'default'}>
                      {component.has_errors ? 'HAS ERRORS' : 'NO ERRORS'}
                    </Tag>
                  </Space>
                ),
                children: <pre className="observer-status-pre">{component.status || '-'}</pre>,
              }))}
            />
          </Flex>
        </Card>

        <Card title="Wait Processed" className="island-shell border-0 xl:col-span-12">
          <Flex vertical gap={12}>
            <Form<WaitFormValues>
              form={waitForm}
              layout="inline"
              onFinish={(values) => waitRequest.run(values.timeout)}
            >
              <Form.Item label="timeout(s)" name="timeout">
                <InputNumber min={1} max={3600} placeholder="例如 60" />
              </Form.Item>
              <Form.Item>
                <Button type="primary" htmlType="submit" loading={waitRequest.loading}>
                  执行 Wait
                </Button>
              </Form.Item>
            </Form>
            <Table<QueueRow>
              rowKey="key"
              dataSource={waitRows}
              pagination={false}
              locale={{ emptyText: '尚未执行 wait 或无队列统计' }}
              columns={[
                { title: 'Queue', dataIndex: 'name', key: 'name' },
                { title: 'Processed', dataIndex: 'processed', key: 'processed', width: 120 },
                { title: 'Requeue', dataIndex: 'requeue_count', key: 'requeue_count', width: 120 },
                { title: 'Errors', dataIndex: 'error_count', key: 'error_count', width: 120 },
                {
                  title: 'Error Details',
                  dataIndex: 'errors',
                  key: 'errors',
                  render: (errors: string[]) => (errors.length ? errors.join('; ') : '-'),
                },
              ]}
            />
          </Flex>
        </Card>
      </div>
    </main>
  )
}
