import { useMemo } from 'react'
import {
  Alert,
  Button,
  Card,
  Collapse,
  Flex,
  Form,
  InputNumber,
  Progress,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd'
import type { TableProps } from 'antd'
import { Navigate, createFileRoute } from '@tanstack/react-router'
import { useRequest } from 'ahooks'
import { RefreshCw } from 'lucide-react'
import { useAdminRuntime } from '@/features/admin/admin-runtime'
import { getErrorText, trpc } from '@/lib/trpcClient'
import { parseStatusTable } from '@/features/system/statusTableParser'

interface WaitFormValues {
  timeout?: number
}

interface QueueMetricsRow {
  key: string
  queue: string
  pending: number
  inProgress: number
  processed: number
  errors: number
  total: number
  isTotal: boolean
}

interface ModelRow {
  key: string
  providerModel: string
  healthy: string
  detail: string
}

interface VikingDbRow {
  key: string
  collection: string
  indexCount: number
  vectorCount: number
  status: string
  isTotal: boolean
}

interface ComponentOverviewRow {
  key: string
  name: string
  healthy: boolean
  hasErrors: boolean
  summary: string
}

export const Route = createFileRoute('/dashboard')({
  component: DashboardPage,
})

function splitStatusTable(status?: string) {
  return parseStatusTable(status).rows
}

function parseInteger(value?: string) {
  if (!value) {
    return 0
  }
  const parsed = Number.parseInt(value.replace(/,/g, ''), 10)
  return Number.isFinite(parsed) ? parsed : 0
}

function parseQueueMetrics(status?: string): QueueMetricsRow[] {
  const rows = splitStatusTable(status)
  const isHeader = (queue: string) => {
    const text = queue.toLowerCase()
    return text === 'queue' || text === '队列'
  }

  return rows
    .filter((row) => row.length >= 6)
    .map((row, index) => {
      const [queue = '未知队列', pending, inProgress, processed, errors, total] = row
      return {
        key: `${queue}-${index}`,
        queue,
        pending: parseInteger(pending),
        inProgress: parseInteger(inProgress),
        processed: parseInteger(processed),
        errors: parseInteger(errors),
        total: parseInteger(total),
        isTotal: queue.toUpperCase() === 'TOTAL',
      }
    })
    .filter((row) => !isHeader(row.queue))
}

function parseVikingDb(status?: string): VikingDbRow[] {
  const rows = splitStatusTable(status)
  return rows
    .filter((row) => row.length >= 4)
    .map((row, index) => {
      const [collection = '-', indexCount, vectorCount, statusText] = row
      return {
        key: `${collection}-${index}`,
        collection,
        indexCount: parseInteger(indexCount),
        vectorCount: parseInteger(vectorCount),
        status: statusText ?? '-',
        isTotal: collection.toUpperCase() === 'TOTAL',
      }
    })
    .filter((row) => row.collection.toLowerCase() !== 'collection')
}

function parseModels(status?: string): ModelRow[] {
  const rows = splitStatusTable(status)
  return rows
    .filter((row) => row.length >= 3)
    .map((row, index) => {
      const [providerModel = '-', healthy = '-', ...rest] = row
      return {
        key: `${providerModel}-${index}`,
        providerModel,
        healthy,
        detail: rest.join(' ') || '-',
      }
    })
    .filter((row) => row.providerModel.toLowerCase() !== 'provider_model')
}

function parseComponentSummary(status?: string) {
  const rows = splitStatusTable(status)
  const summaryRow = rows.find((row) => {
    const first = row[0]?.toLowerCase() ?? ''
    return (
      row.length > 0 &&
      first !== 'queue' &&
      first !== 'collection' &&
      first !== 'provider_model' &&
      first !== '模型键'
    )
  })
  return summaryRow ? summaryRow.join(' | ') : '暂无摘要'
}

function percentage(processed: number, total: number) {
  if (total <= 0) {
    return 0
  }
  return Math.max(0, Math.min(100, Math.round((processed / total) * 100)))
}

function statusColor(ok: boolean) {
  return ok ? 'green' : 'red'
}

function DashboardPage() {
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
        message.success('队列处理状态已更新')
      },
      onError: (error) => {
        message.error(getErrorText(error, '请求失败'))
      },
    },
  )

  const refreshAllLoading =
    healthRequest.loading ||
    readyRequest.loading ||
    debugHealthRequest.loading ||
    systemStatusRequest.loading ||
    observerSystemRequest.loading

  const refreshAll = async () => {
    await Promise.all([
      healthRequest.refresh(),
      readyRequest.refresh(),
      debugHealthRequest.refresh(),
      systemStatusRequest.refresh(),
      observerSystemRequest.refresh(),
    ])
    message.success('仪表盘信息已刷新')
  }

  const componentEntries = useMemo(() => {
    return Object.entries(observerSystemRequest.data?.components ?? {})
  }, [observerSystemRequest.data])

  const queueRows = useMemo(() => {
    const queueStatus = observerSystemRequest.data?.components?.queue?.status
    return parseQueueMetrics(queueStatus)
  }, [observerSystemRequest.data])

  const vikingDbRows = useMemo(() => {
    const vikingDbStatus = observerSystemRequest.data?.components?.vikingdb?.status
    return parseVikingDb(vikingDbStatus)
  }, [observerSystemRequest.data])

  const modelRows = useMemo(() => {
    const modelStatus = observerSystemRequest.data?.components?.models?.status
    return parseModels(modelStatus)
  }, [observerSystemRequest.data])

  const waitRows = useMemo(() => {
    const payload = waitRequest.data
    if (!payload) {
      return [] as { key: string; queue: string; processed: number; requeueCount: number; errorCount: number }[]
    }

    return Object.entries(payload).map(([name, value]) => ({
      key: name,
      queue: name,
      processed: value.processed,
      requeueCount: value.requeue_count,
      errorCount: value.error_count,
    }))
  }, [waitRequest.data])

  const componentOverviewRows = useMemo<ComponentOverviewRow[]>(
    () =>
      componentEntries.map(([name, component]) => ({
        key: name,
        name,
        healthy: component.is_healthy,
        hasErrors: component.has_errors,
        summary: parseComponentSummary(component.status),
      })),
    [componentEntries],
  )

  const healthyComponents = componentOverviewRows.filter((row) => row.healthy).length
  const totalComponents = componentOverviewRows.length
  const queueTotalRow = queueRows.find((row) => row.isTotal)
  const queueProcessed = queueTotalRow?.processed ?? queueRows.reduce((acc, row) => acc + row.processed, 0)
  const queueErrorTotal = queueRows.reduce((acc, row) => acc + row.errors, 0)
  const overallHealthy = Boolean(observerSystemRequest.data?.is_healthy)
  const readyState = readyRequest.data?.status ?? 'unknown'
  const healthVersion = healthRequest.data?.version ?? '-'
  const currentUser = systemStatusRequest.data?.user ?? session?.userId ?? '-'
  const observerErrorCount = observerSystemRequest.data?.errors.length ?? 0
  const systemTags = componentEntries.slice(0, 8)

  const queueTableColumns: TableProps<QueueMetricsRow>['columns'] = [
    {
      title: '队列',
      dataIndex: 'queue',
      key: 'queue',
      render: (value: string, row) => <span className={row.isTotal ? 'font-bold' : 'font-medium'}>{value}</span>,
    },
    { title: '待处理', dataIndex: 'pending', key: 'pending', width: 110 },
    { title: '处理中', dataIndex: 'inProgress', key: 'inProgress', width: 110 },
    { title: '已处理', dataIndex: 'processed', key: 'processed', width: 120 },
    {
      title: '错误',
      dataIndex: 'errors',
      key: 'errors',
      width: 100,
      render: (value: number) => <span className={value > 0 ? 'text-red-600' : ''}>{value}</span>,
    },
    {
      title: '总计',
      dataIndex: 'total',
      key: 'total',
      width: 120,
      align: 'right',
      render: (value: number, row) => (
        <span className={row.isTotal ? 'font-bold text-blue-700' : 'font-medium'}>{value.toLocaleString()}</span>
      ),
    },
  ]

  const modelColumns: TableProps<ModelRow>['columns'] = [
    { title: '模型键', dataIndex: 'providerModel', key: 'providerModel' },
    {
      title: '健康',
      dataIndex: 'healthy',
      key: 'healthy',
      width: 100,
      render: (value: string) => (
        <Tag color={value.toLowerCase() === 'yes' ? 'green' : 'default'}>{value.toLowerCase() === 'yes' ? '是' : '否'}</Tag>
      ),
    },
    { title: '详情', dataIndex: 'detail', key: 'detail', align: 'right' },
  ]

  const waitColumns: TableProps<(typeof waitRows)[number]>['columns'] = [
    { title: '队列', dataIndex: 'queue', key: 'queue' },
    { title: '已处理', dataIndex: 'processed', key: 'processed', width: 120 },
    { title: '重试次数', dataIndex: 'requeueCount', key: 'requeueCount', width: 120 },
    { title: '错误数', dataIndex: 'errorCount', key: 'errorCount', width: 120 },
  ]

  const componentColumns: TableProps<ComponentOverviewRow>['columns'] = [
    { title: '组件', dataIndex: 'name', key: 'name', width: 160 },
    {
      title: '健康状态',
      dataIndex: 'healthy',
      key: 'healthy',
      width: 120,
      render: (value: boolean) => <Tag color={statusColor(value)}>{value ? '健康' : '异常'}</Tag>,
    },
    {
      title: '错误状态',
      dataIndex: 'hasErrors',
      key: 'hasErrors',
      width: 120,
      render: (value: boolean) => <Tag color={value ? 'red' : 'green'}>{value ? '有错误' : '无错误'}</Tag>,
    },
    { title: '摘要', dataIndex: 'summary', key: 'summary', ellipsis: true },
  ]

  if (!session) {
    return <Navigate to="/login" />
  }

  if (session.role !== 'root') {
    return <Navigate to="/knowledge-base" />
  }

  return (
    <main className="h-full w-full overflow-y-auto bg-slate-100/60 px-5 py-6">
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-4">
        <Card className="island-shell border-0">
          <Flex justify="space-between" align="center" wrap gap={12}>
            <Space wrap>
              <Tag color={overallHealthy ? 'green' : 'red'}>
                OpenViking：{overallHealthy ? '健康' : '异常'}
              </Tag>
              <Tag color={readyState === 'ready' ? 'green' : 'default'}>就绪探针：{readyState}</Tag>
              <Tag>用户：{currentUser}</Tag>
              <Tag>版本：{healthVersion}</Tag>
            </Space>
            <Button type="primary" icon={<RefreshCw size={14} />} onClick={refreshAll} loading={refreshAllLoading}>
              刷新全部
            </Button>
          </Flex>
        </Card>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Card className="island-shell border-0">
            <Typography.Text type="secondary">组件数量</Typography.Text>
            <Typography.Title level={2} className="!mb-0 !mt-2">
              {totalComponents}
            </Typography.Title>
          </Card>
          <Card className="island-shell border-0">
            <Typography.Text type="secondary">健康组件</Typography.Text>
            <Typography.Title level={2} className="!mb-0 !mt-2">
              {healthyComponents}
            </Typography.Title>
          </Card>
          <Card className="island-shell border-0">
            <Typography.Text type="secondary">队列累计处理</Typography.Text>
            <Typography.Title level={2} className="!mb-0 !mt-2">
              {queueProcessed.toLocaleString()}
            </Typography.Title>
          </Card>
          <Card className="island-shell border-0">
            <Typography.Text type="secondary">错误总数</Typography.Text>
            <Typography.Title level={2} className="!mb-0 !mt-2">
              {queueErrorTotal + observerErrorCount}
            </Typography.Title>
          </Card>
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-4">
          <Card className="island-shell border-0 xl:col-span-1">
            <Typography.Title level={4} className="!mb-5">
              处理状态
            </Typography.Title>
            <Space direction="vertical" className="w-full" size={18}>
              {queueRows
                .filter((item) => !item.isTotal)
                .map((row) => (
                  <div key={row.key}>
                    <Flex justify="space-between" className="mb-2">
                      <Typography.Text>{row.queue}</Typography.Text>
                      <Typography.Text>{percentage(row.processed, row.total)}%</Typography.Text>
                    </Flex>
                    <Progress percent={percentage(row.processed, row.total)} showInfo={false} />
                  </div>
                ))}
              {!queueRows.filter((item) => !item.isTotal).length ? (
                <Typography.Text type="secondary">暂无队列处理数据</Typography.Text>
              ) : null}
            </Space>
          </Card>

          <Card
            className="island-shell border-0 xl:col-span-3"
            title={
              <Space>
                <span>队列观察</span>
                <Tag color={overallHealthy ? 'green' : 'red'}>{overallHealthy ? '健康' : '异常'}</Tag>
              </Space>
            }
            extra={
              <Space>
                <Button size="small" onClick={() => observerSystemRequest.refresh()} loading={observerSystemRequest.loading}>
                  刷新状态
                </Button>
                <Button
                  size="small"
                  type="primary"
                  loading={waitRequest.loading}
                  onClick={() => waitRequest.run()}
                >
                  同步队列统计
                </Button>
              </Space>
            }
          >
            <Table<QueueMetricsRow>
              rowKey="key"
              size="small"
              pagination={false}
              dataSource={queueRows}
              columns={queueTableColumns}
              locale={{ emptyText: '暂无队列数据' }}
            />
          </Card>
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Card
            className="island-shell border-0"
            title={
              <Space>
                <span>VikingDB</span>
                <Tag color={statusColor(Boolean(observerSystemRequest.data?.components?.vikingdb?.is_healthy))}>
                  {observerSystemRequest.data?.components?.vikingdb?.is_healthy ? '健康' : '异常'}
                </Tag>
              </Space>
            }
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <Card size="small">
                <Typography.Text type="secondary">集合</Typography.Text>
                <div className="mt-1 text-lg font-semibold">{vikingDbRows.find((row) => !row.isTotal)?.collection ?? '-'}</div>
              </Card>
              <Card size="small">
                <Typography.Text type="secondary">索引数</Typography.Text>
                <div className="mt-1 text-lg font-semibold">
                  {(vikingDbRows.find((row) => row.isTotal)?.indexCount ?? vikingDbRows.find((row) => !row.isTotal)?.indexCount ?? 0).toLocaleString()}
                </div>
              </Card>
              <Card size="small">
                <Typography.Text type="secondary">向量数</Typography.Text>
                <div className="mt-1 text-lg font-semibold">
                  {(vikingDbRows.find((row) => row.isTotal)?.vectorCount ?? vikingDbRows.find((row) => !row.isTotal)?.vectorCount ?? 0).toLocaleString()}
                </div>
              </Card>
              <Card size="small">
                <Typography.Text type="secondary">状态</Typography.Text>
                <div className="mt-1 text-lg font-semibold text-emerald-600">
                  {vikingDbRows.find((row) => !row.isTotal)?.status ?? '-'}
                </div>
              </Card>
            </div>
          </Card>

          <Card
            className="island-shell border-0"
            title="模型状态"
            extra={<Typography.Text type="secondary">活跃子系统：{modelRows.filter((row) => row.healthy === 'yes').length}</Typography.Text>}
          >
            <Table<ModelRow>
              rowKey="key"
              size="small"
              pagination={false}
              dataSource={modelRows}
              columns={modelColumns}
              locale={{ emptyText: '暂无模型状态' }}
            />
          </Card>
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Card className="island-shell border-0" title="系统组件概览">
            <Table<ComponentOverviewRow>
              rowKey="key"
              size="small"
              pagination={false}
              dataSource={componentOverviewRows}
              columns={componentColumns}
              locale={{ emptyText: '暂无组件概览' }}
            />
          </Card>

          <Card className="island-shell border-0" title="系统状态详情">
            <Space direction="vertical" className="w-full" size={12}>
              <Alert
                showIcon
                type={overallHealthy ? 'success' : 'warning'}
                message={`整体健康：${overallHealthy ? '健康' : '异常'}`}
                description={
                  observerSystemRequest.data?.errors.length
                    ? observerSystemRequest.data.errors.join('；')
                    : '无全局错误'
                }
              />
              <Collapse
                items={componentEntries.map(([name, component]) => ({
                  key: name,
                  label: (
                    <Space>
                      <span>{name}</span>
                      <Tag color={statusColor(component.is_healthy)}>
                        {component.is_healthy ? '健康' : '异常'}
                      </Tag>
                    </Space>
                  ),
                  children: <pre className="observer-status-pre whitespace-pre-wrap">{component.status || '暂无状态文本'}</pre>,
                }))}
              />
            </Space>
          </Card>
        </div>

        <Card className="island-shell border-0">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_auto] lg:items-center">
            <Space wrap>
              {systemTags.map(([name, component]) => (
                <Tag key={name} color={component.is_healthy ? 'green' : 'red'}>{`${name}: ${component.is_healthy ? '健康' : '异常'}`}</Tag>
              ))}
            </Space>
            <div className="text-right">
              <Typography.Text strong>{queueErrorTotal + observerErrorCount === 0 ? '无错误' : '存在错误'}</Typography.Text>
              <br />
              <Typography.Text type="secondary">最近检查：刚刚</Typography.Text>
            </div>
          </div>
        </Card>

        <Card className="island-shell border-0" title="异步处理校准（wait_processed）">
          <Form<WaitFormValues> form={waitForm} layout="inline" onFinish={(values) => waitRequest.run(values.timeout)}>
            <Form.Item label="超时（秒）" name="timeout">
              <InputNumber min={1} max={3600} placeholder="例如 60" />
            </Form.Item>
            <Form.Item>
              <Button type="primary" htmlType="submit" loading={waitRequest.loading}>
                执行校准
              </Button>
            </Form.Item>
          </Form>
          <Table
            className="mt-4"
            size="small"
            pagination={false}
            dataSource={waitRows}
            columns={waitColumns}
            locale={{ emptyText: '尚未执行 wait_processed' }}
          />
        </Card>
      </div>
    </main>
  )
}
