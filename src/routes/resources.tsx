import { useEffect, useMemo, useState } from 'react'
import {
  Alert,
  Button,
  Card,
  Col,
  Divider,
  Flex,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Row,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Tree,
  Typography,
  Upload,
  message,
} from 'antd'
import { Navigate, createFileRoute } from '@tanstack/react-router'
import { useRequest } from 'ahooks'
import type { DataNode } from 'antd/es/tree'
import type { UploadFile } from 'antd/es/upload/interface'
import { useAdminRuntime } from '@/features/admin/admin-runtime'
import { getErrorText, setTrpcScopeOverride, trpc } from '@/lib/trpcClient'

interface ResourceItem {
  name?: string
  uri: string
  isDir: boolean
  size?: number
}

interface ResourceImportFormValues {
  mode: 'url' | 'file'
  path?: string
  to?: string
  parent?: string
  reason?: string
  instruction?: string
  wait?: boolean
  timeout?: number
}

interface ResourceMoveFormValues {
  fromUri: string
  toUri: string
}

interface WaitFormValues {
  timeout?: number
}

type ReadLevel = 'abstract' | 'overview' | 'read'

interface ResourceTreeNode extends DataNode {
  key: string
  title: string
  uri: string
  name: string
  isDir: boolean
  size: number
  children?: ResourceTreeNode[]
  isLeaf?: boolean
}

interface ResourceNodeMeta {
  uri: string
  name: string
  isDir: boolean
  size: number
}

const RESOURCE_ROOT = 'viking://resources/'
const normalizeTimeout = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined

const normalizeUri = (uri: string) => {
  if (uri === RESOURCE_ROOT) {
    return RESOURCE_ROOT
  }
  return uri.endsWith('/') ? uri.slice(0, -1) : uri
}

const hasUriKey = (keys: string[], uri: string) => {
  const normalized = normalizeUri(uri)
  return keys.some((key) => normalizeUri(key) === normalized)
}

const dedupeKeys = (keys: string[]) => {
  const seen = new Set<string>()
  return keys.filter((key) => {
    const normalized = normalizeUri(key)
    if (seen.has(normalized)) {
      return false
    }
    seen.add(normalized)
    return true
  })
}

const buildAncestorKeys = (uri: string) => {
  const normalized = normalizeUri(uri)
  if (!normalized.startsWith(RESOURCE_ROOT)) {
    return [RESOURCE_ROOT]
  }

  const relative = normalized.slice(RESOURCE_ROOT.length)
  if (!relative) {
    return [RESOURCE_ROOT]
  }

  const segments = relative.split('/').filter(Boolean)
  if (segments.length === 0) {
    return [RESOURCE_ROOT]
  }

  const base = RESOURCE_ROOT.replace(/\/+$/, '')
  const keys = [RESOURCE_ROOT]
  let path = base

  for (const segment of segments) {
    path = `${path}/${segment}`
    keys.push(path)
    keys.push(`${path}/`)
  }

  return dedupeKeys(keys)
}

const replaceTreeChildren = (
  nodes: ResourceTreeNode[],
  targetUri: string,
  children: ResourceTreeNode[],
): ResourceTreeNode[] => {
  const normalizedTarget = normalizeUri(targetUri)

  return nodes.map((node) => {
    if (normalizeUri(node.uri) === normalizedTarget) {
      return {
        ...node,
        children,
      }
    }

    if (!node.children?.length) {
      return node
    }

    return {
      ...node,
      children: replaceTreeChildren(node.children, targetUri, children),
    }
  })
}

const resolveResourceName = (item: ResourceItem) => {
  const explicitName = item.name?.trim()
  if (explicitName) {
    return explicitName
  }

  const normalized = normalizeUri(item.uri)
  const lastSlash = normalized.lastIndexOf('/')
  if (lastSlash < 0 || lastSlash >= normalized.length - 1) {
    return item.uri
  }

  return normalized.slice(lastSlash + 1)
}

const toTreeNodes = (items: ResourceItem[]): ResourceTreeNode[] => {
  const withDisplayName = items.map((item) => ({
    item,
    displayName: resolveResourceName(item),
  }))

  const sorted = withDisplayName.sort((a, b) => {
    if (a.item.isDir !== b.item.isDir) {
      return a.item.isDir ? -1 : 1
    }
    return a.displayName.localeCompare(b.displayName, 'zh-CN')
  })

  return sorted.map(({ item, displayName }) => ({
    key: item.uri,
    title: displayName,
    uri: item.uri,
    name: displayName,
    size: item.size ?? 0,
    isDir: item.isDir,
    isLeaf: !item.isDir,
    children: item.isDir ? [] : undefined,
  }))
}

const getAllowedLevels = (isDir: boolean): ReadLevel[] => (isDir ? ['abstract', 'overview'] : ['read'])
const getDefaultLevel = (isDir: boolean): ReadLevel => (isDir ? 'overview' : 'read')

function fileToBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const text = String(reader.result ?? '')
      const marker = 'base64,'
      const idx = text.indexOf(marker)
      if (idx === -1) {
        reject(new Error('无法解析文件内容'))
        return
      }
      resolve(text.slice(idx + marker.length))
    }
    reader.onerror = () => reject(reader.error ?? new Error('读取文件失败'))
    reader.readAsDataURL(file)
  })
}

export const Route = createFileRoute('/resources')({
  component: ResourcesPage,
})

export function ResourcesPage() {
  const { session } = useAdminRuntime()
  const [importForm] = Form.useForm<ResourceImportFormValues>()
  const [moveForm] = Form.useForm<ResourceMoveFormValues>()
  const [waitForm] = Form.useForm<WaitFormValues>()

  const [currentUri, setCurrentUri] = useState(RESOURCE_ROOT)
  const [uriInput, setUriInput] = useState(RESOURCE_ROOT)

  const [selectedUri, setSelectedUri] = useState('')
  const [selectedKeys, setSelectedKeys] = useState<string[]>([])
  const [selectedLevel, setSelectedLevel] = useState<ReadLevel>('overview')

  const [treeData, setTreeData] = useState<ResourceTreeNode[]>([])
  const [expandedKeys, setExpandedKeys] = useState<string[]>([RESOURCE_ROOT])
  const [loadedKeys, setLoadedKeys] = useState<string[]>([])
  const [nodeMeta, setNodeMeta] = useState<Record<string, ResourceNodeMeta>>({})

  const [selectedUpload, setSelectedUpload] = useState<UploadFile | null>(null)
  const [moveOpen, setMoveOpen] = useState(false)
  const [rootScopeDraft, setRootScopeDraft] = useState({ accountId: '', userId: '' })
  const [rootScope, setRootScope] = useState<{ accountId: string; userId: string } | null>(null)
  const isRootSession = session?.role === 'root'
  const canAccessResources = Boolean(
    session && (!isRootSession || (rootScope?.accountId && rootScope?.userId)),
  )

  useEffect(() => {
    if (!session || session.role !== 'root') {
      setTrpcScopeOverride(null)
      return
    }
    setTrpcScopeOverride(rootScope)
  }, [rootScope, session])

  useEffect(() => {
    return () => {
      setTrpcScopeOverride(null)
    }
  }, [])

  const selectedNode = useMemo(() => {
    if (!selectedUri) {
      return null
    }

    return nodeMeta[selectedUri] ?? nodeMeta[normalizeUri(selectedUri)] ?? null
  }, [nodeMeta, selectedUri])

  const appendNodeMeta = (items: ResourceTreeNode[]) => {
    setNodeMeta((previous) => {
      const next = { ...previous }
      for (const item of items) {
        const value: ResourceNodeMeta = {
          uri: item.uri,
          name: item.name,
          isDir: item.isDir,
          size: item.size,
        }
        next[item.uri] = value
        next[normalizeUri(item.uri)] = value
      }
      return next
    })
  }

  const applyChildren = (parentUri: string, items: ResourceItem[]) => {
    const children = toTreeNodes(items)
    appendNodeMeta(children)

    if (normalizeUri(parentUri) === normalizeUri(RESOURCE_ROOT)) {
      setTreeData(children)
    } else {
      setTreeData((previous) => replaceTreeChildren(previous, parentUri, children))
    }

    setLoadedKeys((previous) => dedupeKeys([...previous, parentUri]))
  }

  const listResources = async (uri: string) => {
    if (!canAccessResources) {
      return []
    }

    return trpc.resources.ls.query({ uri, recursive: false, simple: false })
  }

  const refreshBranch = async (uri: string) => {
    if (!canAccessResources) {
      return
    }

    const data = await listResources(uri)
    applyChildren(uri, data ?? [])
  }

  const resetTreeAndReload = async () => {
    setTreeData([])
    setLoadedKeys([])
    setExpandedKeys([RESOURCE_ROOT])
    setNodeMeta({})
    await refreshBranch(currentUri)
  }

  const resourcesRequest = useRequest(async () => await listResources(currentUri), {
    refreshDeps: [currentUri, session, canAccessResources],
    onSuccess: (data) => {
      applyChildren(currentUri, data ?? [])
      setExpandedKeys((previous) => dedupeKeys([...previous, ...buildAncestorKeys(currentUri)]))
    },
    onError: (error) => {
      message.error(getErrorText(error, '读取资源目录失败'))
    },
  })

  const readRequest = useRequest(
    async (input: { uri: string; level: ReadLevel }) => trpc.resources.read.query(input),
    { manual: true },
  )

  const importRequest = useRequest(
    async (values: ResourceImportFormValues) => {
      if (!canAccessResources) {
        throw new Error('ROOT 访问资源前请先填写 account_id 和 user_id')
      }

      if (values.to && values.parent) {
        throw new Error('to 和 parent 不能同时设置')
      }

      if (values.mode === 'url') {
        if (!values.path?.trim()) {
          throw new Error('URL 模式下 path 不能为空')
        }

        return await trpc.resources.addFromUrl.mutate({
          path: values.path.trim(),
          to: values.to?.trim() || undefined,
          parent: values.parent?.trim() || undefined,
          reason: values.reason?.trim() || undefined,
          instruction: values.instruction?.trim() || undefined,
          wait: Boolean(values.wait),
          timeout: normalizeTimeout(values.timeout),
        })
      }

      if (!selectedUpload?.originFileObj) {
        throw new Error('请选择要上传的文件')
      }

      const file = selectedUpload.originFileObj as File
      const dataBase64 = await fileToBase64(file)

      return await trpc.resources.addFromUpload.mutate({
        fileName: file.name,
        mimeType: file.type || undefined,
        dataBase64,
        to: values.to?.trim() || undefined,
        parent: values.parent?.trim() || undefined,
        reason: values.reason?.trim() || undefined,
        instruction: values.instruction?.trim() || undefined,
        wait: Boolean(values.wait),
        timeout: normalizeTimeout(values.timeout),
      })
    },
    {
      manual: true,
      onSuccess: async (result) => {
        if (!result) {
          return
        }
        message.success(`导入成功：${result.root_uri}`)
        importForm.resetFields()
        setSelectedUpload(null)
        await resetTreeAndReload()
      },
      onError: (error) => {
        message.error(getErrorText(error, '导入失败'))
      },
    },
  )

  const waitRequest = useRequest(
    async (timeout?: number) => {
      if (!canAccessResources) {
        return null
      }
      return trpc.resources.wait.mutate({ timeout })
    },
    {
      manual: true,
      onSuccess: () => {
        message.success('队列处理状态已更新')
      },
      onError: (error) => {
        message.error(getErrorText(error, '执行 wait 失败'))
      },
    },
  )

  useEffect(() => {
    setUriInput(currentUri)
  }, [currentUri])

  const waitRows = useMemo(() => {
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

  const openRead = async (uri: string, level: ReadLevel) => {
    if (!canAccessResources) {
      message.warning('ROOT 访问资源前请先填写 account_id 和 user_id')
      return
    }

    setSelectedUri(uri)
    setSelectedKeys([uri])
    setSelectedLevel(level)
    try {
      await readRequest.runAsync({ uri, level })
    } catch (error) {
      message.error(getErrorText(error, '读取资源失败'))
    }
  }

  const openMoveDialog = (fromUri: string) => {
    moveForm.setFieldsValue({
      fromUri,
      toUri: fromUri,
    })
    setMoveOpen(true)
  }

  const doMove = async (values: ResourceMoveFormValues) => {
    if (!canAccessResources) {
      message.warning('ROOT 访问资源前请先填写 account_id 和 user_id')
      return
    }

    try {
      await trpc.resources.mv.mutate(values)
      message.success('资源移动成功')
      setMoveOpen(false)
      await resetTreeAndReload()
    } catch (error) {
      message.error(getErrorText(error, '资源移动失败'))
    }
  }

  const doDelete = (uri: string, isDir: boolean) => {
    if (!canAccessResources) {
      message.warning('ROOT 访问资源前请先填写 account_id 和 user_id')
      return
    }

    let recursive = false
    Modal.confirm({
      title: `确认删除资源 ${uri} ?`,
      content: isDir ? '目录删除默认不开启递归。若要递归删除，请在确认后再勾选。' : '该操作不可撤销。',
      okButtonProps: { danger: true },
      icon: null,
      onOk: async () => {
        try {
          await trpc.resources.rm.mutate({ uri, recursive: isDir ? recursive : false })
          message.success('资源删除成功')
          if (normalizeUri(selectedUri) === normalizeUri(uri)) {
            setSelectedUri('')
            setSelectedKeys([])
            readRequest.cancel()
          }
          await resetTreeAndReload()
        } catch (error) {
          message.error(getErrorText(error, '资源删除失败'))
        }
      },
      okText: '删除',
      cancelText: '取消',
      footer: (_, { OkBtn, CancelBtn }) => (
        <Flex align="center" justify="space-between" className="w-full">
          {isDir ? (
            <Space>
              <Switch onChange={(checked) => (recursive = checked)} />
              <Typography.Text>递归删除目录</Typography.Text>
            </Space>
          ) : (
            <span />
          )}
          <Space>
            <CancelBtn />
            <OkBtn />
          </Space>
        </Flex>
      ),
    })
  }

  const applyUriNavigation = () => {
    if (!canAccessResources) {
      message.warning('ROOT 访问资源前请先填写 account_id 和 user_id')
      return
    }

    const next = uriInput.trim()
    if (!next.startsWith('viking://')) {
      message.error('请输入 viking:// 开头的资源路径')
      return
    }

    setCurrentUri(next)
    setSelectedUri(next)
    setSelectedKeys([next])
    setExpandedKeys((previous) => dedupeKeys([...previous, ...buildAncestorKeys(next)]))
  }

  const handleLoadData = async (treeNode: DataNode) => {
    if (!canAccessResources) {
      return
    }

    const node = treeNode as ResourceTreeNode
    if (!node.isDir || hasUriKey(loadedKeys, node.uri)) {
      return
    }

    try {
      const data = await listResources(node.uri)
      applyChildren(node.uri, data ?? [])
      setExpandedKeys((previous) => dedupeKeys([...previous, node.uri]))
    } catch (error) {
      message.error(getErrorText(error, '加载子目录失败'))
    }
  }

  if (!session) {
    return <Navigate to="/login" />
  }

  const previewLevelItems = selectedNode
    ? getAllowedLevels(selectedNode.isDir).map((level) => ({
        key: level,
        label:
          level === 'abstract'
            ? 'L0 摘要'
            : level === 'overview'
              ? 'L1 概览'
              : 'L2 正文',
      }))
    : []

  return (
    <main className="h-full w-full overflow-y-auto px-4 py-4">
      {isRootSession ? (
        <Card className="island-shell border-0 mb-4" title="ROOT 租户范围">
          <Flex vertical gap={12}>
            <Alert
              type={canAccessResources ? 'success' : 'warning'}
              showIcon
              message={canAccessResources ? '已应用租户范围' : '请先设置租户范围'}
              description={
                canAccessResources
                  ? `当前范围：${rootScope?.accountId}/${rootScope?.userId}`
                  : 'ROOT 访问 resources/content 等租户数据接口时，必须提供 account_id 和 user_id。'
              }
            />
            <Space wrap>
              <Input
                value={rootScopeDraft.accountId}
                onChange={(event) =>
                  setRootScopeDraft((previous) => ({ ...previous, accountId: event.target.value }))
                }
                placeholder="account_id"
                className="w-[220px]"
              />
              <Input
                value={rootScopeDraft.userId}
                onChange={(event) =>
                  setRootScopeDraft((previous) => ({ ...previous, userId: event.target.value }))
                }
                placeholder="user_id"
                className="w-[220px]"
              />
              <Button
                type="primary"
                onClick={async () => {
                  const accountId = rootScopeDraft.accountId.trim()
                  const userId = rootScopeDraft.userId.trim()
                  if (!accountId || !userId) {
                    message.error('请填写 account_id 和 user_id')
                    return
                  }

                  const nextScope = { accountId, userId }
                  setRootScope(nextScope)
                  setTrpcScopeOverride(nextScope)
                  await resetTreeAndReload()
                }}
              >
                应用范围
              </Button>
              <Button
                onClick={() => {
                  setRootScope(null)
                  setTrpcScopeOverride(null)
                  setTreeData([])
                  setSelectedUri('')
                  setSelectedKeys([])
                  setNodeMeta({})
                }}
              >
                清空范围
              </Button>
            </Space>
          </Flex>
        </Card>
      ) : null}


      <Row gutter={[16, 16]}>
        <Col xs={24} xl={11}>
          <Card className="island-shell border-0" title="资源目录">
            <Flex vertical gap={12}>
              <Space wrap>
                <Button disabled={currentUri === RESOURCE_ROOT} onClick={() => setCurrentUri(RESOURCE_ROOT)}>
                  返回根目录
                </Button>
                <Button onClick={() => resourcesRequest.refresh()} loading={resourcesRequest.loading}>
                  刷新当前目录
                </Button>
                <Tag color="blue">{currentUri}</Tag>
              </Space>

              <Input
                value={uriInput}
                onChange={(event) => setUriInput(event.target.value)}
                onPressEnter={applyUriNavigation}
                placeholder="viking://resources/"
                addonAfter={
                  <Button size="small" type="link" onClick={applyUriNavigation}>
                    跳转
                  </Button>
                }
              />

              <Tree
                blockNode
                showLine
                height={460}
                treeData={treeData}
                selectedKeys={selectedKeys}
                expandedKeys={expandedKeys}
                loadedKeys={loadedKeys}
                onExpand={(keys) => setExpandedKeys(keys.map(String))}
                loadData={handleLoadData}
                onSelect={(keys, info) => {
                  const key = keys[0] ? String(keys[0]) : ''
                  setSelectedKeys(key ? [key] : [])
                  setSelectedUri(key)

                  if (!key) {
                    readRequest.cancel()
                    return
                  }

                  const node = info.node as ResourceTreeNode
                  const defaultLevel = getDefaultLevel(node.isDir)
                  if (node.isDir) {
                    setCurrentUri(node.uri)
                    setExpandedKeys((previous) => dedupeKeys([...previous, node.uri]))
                  }

                  void openRead(node.uri, defaultLevel)
                }}
                titleRender={(nodeData) => {
                  const node = nodeData as ResourceTreeNode
                  return (
                    <Flex align="center" justify="space-between" className="w-full gap-2">
                      <Space size={8}>
                        <Typography.Text>{node.name}</Typography.Text>
                        <Tag color={node.isDir ? 'cyan' : 'default'}>{node.isDir ? '目录' : '文件'}</Tag>
                      </Space>
                      {!node.isDir ? (
                        <Typography.Text type="secondary" className="text-xs">
                          {node.size}
                        </Typography.Text>
                      ) : null}
                    </Flex>
                  )
                }}
              />
            </Flex>
          </Card>
        </Col>

        <Col xs={24} xl={8}>
          <Card className="island-shell border-0" title="操作面板">
            <Tabs
              defaultActiveKey="preview"
              items={[
                {
                  key: 'preview',
                  label: '内容预览',
                  children: (
                    <Flex vertical gap={10}>
                      <Card
                        size="small"
                        title="已选节点"
                        extra={selectedNode ? <Tag color={selectedNode.isDir ? 'cyan' : 'default'}>{selectedNode.isDir ? '目录' : '文件'}</Tag> : null}
                      >
                        <Flex vertical gap={10}>
                          <Typography.Text type="secondary">
                            {selectedUri || '请先从左侧树形目录选择节点'}
                          </Typography.Text>

                          <Space wrap>
                            {selectedNode?.isDir ? (
                              <Button onClick={() => setCurrentUri(selectedNode.uri)}>进入目录</Button>
                            ) : (
                              <Button
                                disabled={!selectedUri}
                                onClick={() => {
                                  if (!selectedUri) {
                                    return
                                  }
                                  void openRead(selectedUri, 'read')
                                }}
                              >
                                正文
                              </Button>
                            )}
                            <Button disabled={!selectedUri} onClick={() => selectedUri && openMoveDialog(selectedUri)}>
                              移动
                            </Button>
                            <Button
                              danger
                              disabled={!selectedNode}
                              onClick={() => {
                                if (!selectedNode) {
                                  return
                                }
                                doDelete(selectedNode.uri, selectedNode.isDir)
                              }}
                            >
                              删除
                            </Button>
                          </Space>
                        </Flex>
                      </Card>

                      <Tabs
                        activeKey={previewLevelItems.length ? selectedLevel : undefined}
                        items={previewLevelItems}
                        onChange={(activeKey) => {
                          if (!selectedUri) {
                            return
                          }
                          void openRead(selectedUri, activeKey as ReadLevel)
                        }}
                      />

                      <pre className="observer-status-pre max-h-[400px]">{readRequest.data || '-'}</pre>
                    </Flex>
                  ),
                },
                {
                  key: 'import',
                  label: '导入资源',
                  children: (
                    <Form<ResourceImportFormValues>
                      form={importForm}
                      layout="vertical"
                      initialValues={{ mode: 'url', wait: false }}
                      onFinish={(values) => importRequest.run(values)}
                    >
                      <Form.Item name="mode" label="导入方式">
                        <Radio.Group>
                          <Radio.Button value="url">URL</Radio.Button>
                          <Radio.Button value="file">本地文件</Radio.Button>
                        </Radio.Group>
                      </Form.Item>

                      <Form.Item noStyle shouldUpdate>
                        {({ getFieldValue }) => {
                          const mode = getFieldValue('mode') as 'url' | 'file'
                          if (mode === 'url') {
                            return (
                              <Form.Item
                                label="path"
                                name="path"
                                rules={[{ required: true, message: '请输入 URL' }]}
                              >
                                <Input placeholder="https://example.com/doc.md" />
                              </Form.Item>
                            )
                          }

                          return (
                            <Form.Item label="上传文件">
                              <Upload
                                maxCount={1}
                                beforeUpload={() => false}
                                onChange={(info) => {
                                  setSelectedUpload(info.fileList[0] ?? null)
                                }}
                              >
                                <Button>选择文件</Button>
                              </Upload>
                            </Form.Item>
                          )
                        }}
                      </Form.Item>

                      <Form.Item label="to" name="to">
                        <Input placeholder="viking://resources/path/to" />
                      </Form.Item>
                      <Form.Item label="parent" name="parent">
                        <Input placeholder="viking://resources/path/" />
                      </Form.Item>
                      <Form.Item label="reason" name="reason">
                        <Input />
                      </Form.Item>
                      <Form.Item label="instruction" name="instruction">
                        <Input.TextArea rows={2} />
                      </Form.Item>
                      <Divider className="my-2" />
                      <Form.Item label="wait" name="wait" valuePropName="checked">
                        <Switch />
                      </Form.Item>
                      <Form.Item label="timeout(s)" name="timeout">
                        <InputNumber min={1} max={3600} className="w-full" />
                      </Form.Item>

                      <Form.Item className="mb-0">
                        <Button type="primary" htmlType="submit" loading={importRequest.loading} block>
                          开始导入
                        </Button>
                      </Form.Item>
                    </Form>
                  ),
                },
                {
                  key: 'queue',
                  label: '处理队列',
                  children: (
                    <Flex vertical gap={10}>
                      <Form<WaitFormValues>
                        form={waitForm}
                        layout="inline"
                        onFinish={(values) => waitRequest.run(values.timeout)}
                      >
                        <Form.Item name="timeout" label="timeout">
                          <InputNumber min={1} max={3600} />
                        </Form.Item>
                        <Form.Item>
                          <Button htmlType="submit" type="primary" loading={waitRequest.loading}>
                            Wait
                          </Button>
                        </Form.Item>
                      </Form>

                      <Table
                        size="small"
                        rowKey="key"
                        dataSource={waitRows}
                        pagination={false}
                        locale={{ emptyText: '暂无队列结果' }}
                        columns={[
                          { title: 'Queue', dataIndex: 'name', key: 'name' },
                          { title: 'Processed', dataIndex: 'processed', key: 'processed', width: 96 },
                          { title: 'Errors', dataIndex: 'error_count', key: 'error_count', width: 86 },
                        ]}
                      />
                    </Flex>
                  ),
                },
              ]}
            />
          </Card>
        </Col>
      </Row>

      <Modal
        title="移动资源"
        open={moveOpen}
        onCancel={() => setMoveOpen(false)}
        onOk={() => moveForm.submit()}
        okText="执行移动"
      >
        <Form<ResourceMoveFormValues> form={moveForm} layout="vertical" onFinish={doMove}>
          <Form.Item label="from_uri" name="fromUri" rules={[{ required: true }]}> 
            <Input />
          </Form.Item>
          <Form.Item label="to_uri" name="toUri" rules={[{ required: true }]}> 
            <Input />
          </Form.Item>
        </Form>
      </Modal>
    </main>
  )
}
