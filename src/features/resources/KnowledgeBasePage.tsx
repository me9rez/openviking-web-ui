import { useEffect, useState } from 'react'
import { Button, Card, Flex, Input, Modal, Space, Table, Tag, Tree, Typography, message } from 'antd'
import type { DataNode } from 'antd/es/tree'
import { Navigate, useNavigate } from '@tanstack/react-router'
import { useRequest } from 'ahooks'
import { FolderPlus, RefreshCw, Upload } from 'lucide-react'
import { useResourceAccess } from '@/features/resources/useResourceAccess'
import { getErrorText, trpc } from '@/lib/trpcClient'

interface ResourceItem {
  name?: string
  uri: string
  isDir: boolean
  size?: number
}

interface ResourceTreeNode extends DataNode {
  key: string
  title: string
  uri: string
  isDir: boolean
  children?: ResourceTreeNode[]
  isLeaf?: boolean
}

const RESOURCE_ROOT = 'viking://resources/'

const normalizeUri = (uri: string) => (uri === RESOURCE_ROOT ? RESOURCE_ROOT : uri.replace(/\/+$/, ''))

const dedupeKeys = (keys: string[]) => Array.from(new Set(keys.map((key) => normalizeUri(key))))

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

const resolveName = (item: ResourceItem) => {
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

const toTreeNodes = (items: ResourceItem[]) =>
  items
    .filter((item) => item.isDir)
    .sort((a, b) => resolveName(a).localeCompare(resolveName(b), 'zh-CN'))
    .map((item) => ({
      key: item.uri,
      title: resolveName(item),
      uri: item.uri,
      isDir: true,
      isLeaf: false,
      children: [],
    }))

const inferFileType = (uri: string) => {
  const name = uri.split('/').pop() ?? ''
  const idx = name.lastIndexOf('.')
  if (idx === -1) {
    return '文件'
  }
  return name.slice(idx + 1).toUpperCase()
}

const toChildDirectoryUri = (parentUri: string, folderName: string) => {
  const normalizedParent = normalizeUri(parentUri)
  const normalizedFolderName = folderName.trim().replace(/^\/+|\/+$/g, '')
  if (normalizedParent === RESOURCE_ROOT) {
    return `${RESOURCE_ROOT}${normalizedFolderName}/`
  }
  return `${normalizedParent}/${normalizedFolderName}/`
}

const validateFolderName = (folderName: string) => {
  const normalized = folderName.trim().replace(/^\/+|\/+$/g, '')
  if (!normalized) {
    return '请输入文件夹名称'
  }
  if (normalized === '.' || normalized === '..' || normalized.includes('..')) {
    return '文件夹名称不合法'
  }
  if (/[\\:*?"<>|]/.test(normalized)) {
    return '文件夹名称包含非法字符'
  }
  return ''
}

export function KnowledgeBasePage() {
  const navigate = useNavigate()
  const { session, isRootSession, canAccessResources, selectedAccountId, selectedUserId } =
    useResourceAccess()
  const [currentUri, setCurrentUri] = useState(RESOURCE_ROOT)
  const [treeData, setTreeData] = useState<ResourceTreeNode[]>([])
  const [expandedKeys, setExpandedKeys] = useState<string[]>([RESOURCE_ROOT])
  const [loadedKeys, setLoadedKeys] = useState<string[]>([])
  const [selectedTreeKeys, setSelectedTreeKeys] = useState<string[]>([])
  const [uriInput, setUriInput] = useState(RESOURCE_ROOT)
  const [mkdirLoading, setMkdirLoading] = useState(false)
  const canRequestResources = canAccessResources

  const listResources = async (uri: string) => {
    if (!canRequestResources) {
      return []
    }

    return trpc.resources.ls.query({ uri, recursive: false, simple: false })
  }

  const applyChildren = (parentUri: string, items: ResourceItem[]) => {
    const children = toTreeNodes(items)
    if (normalizeUri(parentUri) === normalizeUri(RESOURCE_ROOT)) {
      setTreeData(children)
    } else {
      setTreeData((previous) => replaceTreeChildren(previous, parentUri, children))
    }

    setLoadedKeys((previous) => dedupeKeys([...previous, parentUri]))
  }

  const resourcesRequest = useRequest(async () => await listResources(currentUri), {
    refreshDeps: [currentUri, canRequestResources, selectedAccountId, selectedUserId, session],
    onSuccess: (data) => {
      applyChildren(currentUri, data ?? [])
    },
    onError: (error) => {
      message.error(getErrorText(error, '读取资源目录失败'))
    },
  })

  useEffect(() => {
    setUriInput(currentUri)
  }, [currentUri])

  useEffect(() => {
    if (!isRootSession) {
      return
    }

    setCurrentUri(RESOURCE_ROOT)
    setUriInput(RESOURCE_ROOT)
    setSelectedTreeKeys([])
    setLoadedKeys([])
    setTreeData([])
  }, [canRequestResources, isRootSession, selectedAccountId, selectedUserId])

  if (!session) {
    return <Navigate to="/login" />
  }

  const files = (resourcesRequest.data ?? []).filter((item) => !item.isDir)

  return (
    <main className="kb-page h-full w-full overflow-y-auto px-5 py-5">

      <Flex justify="space-between" align="start" className="mb-4 gap-3">
        <div>
          <Typography.Title level={2} className="!mb-1">
            知识库
          </Typography.Title>
          <Typography.Paragraph className="!mb-0 text-[15px] !text-slate-500">
            管理和检索团队的核心知识资产
          </Typography.Paragraph>
        </div>
        <Space>
          <Button
            icon={<RefreshCw size={16} />}
            loading={resourcesRequest.loading}
            onClick={async () => {
              if (!canRequestResources) {
                message.error(
                  isRootSession ? '请先在顶部选择目标 account/user' : '当前无权限访问资源',
                )
                return
              }

              setLoadedKeys((previous) =>
                previous.filter((key) => normalizeUri(key) !== normalizeUri(currentUri)),
              )
              await resourcesRequest.refreshAsync()
            }}
          >
            刷新列表
          </Button>
          <Button
            icon={<FolderPlus size={16} />}
            loading={mkdirLoading}
            onClick={() => {
              if (!canRequestResources) {
                message.error(
                  isRootSession ? '请先在顶部选择目标 account/user' : '当前无权限访问资源',
                )
                return
              }

              let nextFolderName = ''
              Modal.confirm({
                title: '新建文件夹',
                content: (
                  <Input
                    autoFocus
                    placeholder="请输入文件夹名称"
                    onChange={(event) => {
                      nextFolderName = event.target.value
                    }}
                  />
                ),
                okText: '创建',
                cancelText: '取消',
                onOk: async () => {
                  const errorText = validateFolderName(nextFolderName)
                  if (errorText) {
                    message.error(errorText)
                    throw new Error(errorText)
                  }

                  const targetUri = toChildDirectoryUri(currentUri, nextFolderName)
                  setMkdirLoading(true)
                  try {
                    await trpc.resources.mkdir.mutate({ uri: targetUri })
                    message.success('文件夹创建成功')
                    setExpandedKeys((previous) => dedupeKeys([...previous, currentUri]))
                    setLoadedKeys((previous) =>
                      previous.filter((key) => normalizeUri(key) !== normalizeUri(currentUri)),
                    )
                    await resourcesRequest.refreshAsync()
                  } catch (error) {
                    message.error(getErrorText(error, '创建目录失败'))
                    throw error
                  } finally {
                    setMkdirLoading(false)
                  }
                },
              })
            }}
          >
            新建文件夹
          </Button>
          <Button
            type="primary"
            icon={<Upload size={16} />}
            onClick={() => navigate({ to: '/upload' })}
          >
            上传
          </Button>
        </Space>
      </Flex>

      <Flex gap={16} wrap className="min-h-[620px]">
        <Card className="kb-tree-card" variant="outlined">
          <Flex vertical gap={10}>
            <Typography.Text strong className="text-slate-500">
              目录树
            </Typography.Text>
            <Input
              value={uriInput}
              onChange={(event) => setUriInput(event.target.value)}
              onPressEnter={() => {
                if (!uriInput.startsWith('viking://')) {
                  message.error('请输入 viking:// 开头的资源路径')
                  return
                }
                setCurrentUri(uriInput.trim())
              }}
              placeholder="viking://resources/"
            />
            <Tree
              blockNode
              showLine
              height={540}
              treeData={treeData}
              selectedKeys={selectedTreeKeys}
              expandedKeys={expandedKeys}
              loadedKeys={loadedKeys}
              onExpand={(keys) => setExpandedKeys(keys.map(String))}
              loadData={async (treeNode) => {
                const node = treeNode as ResourceTreeNode
                if (!node.isDir || loadedKeys.includes(normalizeUri(node.uri))) {
                  return
                }

                try {
                  const data = await listResources(node.uri)
                  applyChildren(node.uri, data ?? [])
                  setExpandedKeys((previous) => dedupeKeys([...previous, node.uri]))
                } catch (error) {
                  message.error(getErrorText(error, '加载目录失败'))
                }
              }}
              onSelect={(keys, info) => {
                const selected = keys[0] ? String(keys[0]) : ''
                setSelectedTreeKeys(selected ? [selected] : [])
                const node = info.node as ResourceTreeNode
                if (!node?.uri) {
                  return
                }
                setCurrentUri(node.uri)
              }}
            />
          </Flex>
        </Card>

        <Card className="kb-table-card flex-1" variant="outlined">
          <Table<ResourceItem>
            rowKey="uri"
            loading={resourcesRequest.loading}
            dataSource={files}
            pagination={{
              showSizeChanger: true,
              defaultPageSize: 20,
              pageSizeOptions: [10, 20, 50],
              showTotal: (total) => `共 ${total} 条数据`,
            }}
            locale={{
              emptyText: canRequestResources
                ? '当前目录暂无文件'
                : isRootSession
                  ? 'ROOT 请先在顶部选择目标 account/user'
                  : '请先设置可访问范围',
            }}
            columns={[
              {
                title: '文件名',
                dataIndex: 'name',
                key: 'name',
                render: (_, row) => (
                  <Typography.Text className="text-[15px]">{resolveName(row)}</Typography.Text>
                ),
              },
              {
                title: '类型',
                key: 'type',
                width: 96,
                render: (_, row) => <Tag>{inferFileType(row.uri)}</Tag>,
              },
              {
                title: '状态',
                key: 'status',
                width: 100,
                render: () => <Tag color="success">已导入</Tag>,
              },
              {
                title: 'VIKING URI',
                dataIndex: 'uri',
                key: 'uri',
                render: (value: string) => (
                  <Typography.Text className="text-xs !text-slate-500">{value}</Typography.Text>
                ),
              },
              {
                title: '更新时间',
                key: 'updatedAt',
                width: 128,
                render: () => <Typography.Text type="secondary">--</Typography.Text>,
              },
              {
                title: '操作',
                key: 'actions',
                width: 92,
                render: () => (
                  <Button size="small" disabled>
                    更多
                  </Button>
                ),
              },
            ]}
          />
        </Card>
      </Flex>
    </main>
  )
}
