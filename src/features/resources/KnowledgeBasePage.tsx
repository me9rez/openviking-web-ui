import { useEffect, useRef, useState } from 'react'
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
  modTime?: string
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
const TEXT_EXTENSIONS = new Set([
  'md',
  'txt',
  'json',
  'yaml',
  'yml',
  'toml',
  'py',
  'js',
  'ts',
  'tsx',
  'jsx',
  'java',
  'go',
  'html',
  'htm',
  'css',
  'xml',
  'csv',
  'log',
])

type PreviewKind = 'text' | 'image' | 'audio' | 'video' | 'pdf' | 'unsupported'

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

const inferExtension = (uri: string) => {
  const name = uri.split('/').pop() ?? ''
  const idx = name.lastIndexOf('.')
  if (idx === -1 || idx >= name.length - 1) {
    return ''
  }
  return name.slice(idx + 1).toLowerCase()
}

const isTextResource = (uri: string) => TEXT_EXTENSIONS.has(inferExtension(uri))

const formatModTime = (value?: string) => {
  if (!value) {
    return '--'
  }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return '--'
  }
  return date.toLocaleString('zh-CN', { hour12: false })
}

const toSiblingUri = (fromUri: string, fileName: string) => {
  const idx = fromUri.lastIndexOf('/')
  if (idx === -1) {
    return fileName
  }
  const parent = fromUri.slice(0, idx + 1)
  return `${parent}${fileName}`
}

const validateFileName = (fileName: string, previousName: string) => {
  const next = fileName.trim()
  if (!next) {
    return '请输入文件名'
  }
  if (next === previousName) {
    return '文件名未变化'
  }
  if (/[\\/:*?"<>|]/.test(next)) {
    return '文件名包含非法字符'
  }
  return ''
}

const base64ToBlob = (dataBase64: string, mimeType: string) => {
  const binary = atob(dataBase64)
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' })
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
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewTitle, setPreviewTitle] = useState('')
  const [previewText, setPreviewText] = useState('')
  const [previewKind, setPreviewKind] = useState<PreviewKind>('unsupported')
  const [previewMimeType, setPreviewMimeType] = useState('')
  const [previewFileName, setPreviewFileName] = useState('')
  const objectUrlRef = useRef<string | null>(null)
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

  const clearPreviewObjectUrl = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current)
      objectUrlRef.current = null
    }
  }

  useEffect(() => {
    return () => {
      clearPreviewObjectUrl()
    }
  }, [])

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

  const refreshCurrentDirectory = async () => {
    setLoadedKeys((previous) => previous.filter((key) => normalizeUri(key) !== normalizeUri(currentUri)))
    await resourcesRequest.refreshAsync()
  }

  const closePreview = () => {
    setPreviewOpen(false)
    setPreviewLoading(false)
    setPreviewTitle('')
    setPreviewText('')
    setPreviewKind('unsupported')
    setPreviewMimeType('')
    setPreviewFileName('')
    clearPreviewObjectUrl()
  }

  const handleDownloadPreview = () => {
    if (!objectUrlRef.current) {
      return
    }
    const anchor = document.createElement('a')
    anchor.href = objectUrlRef.current
    anchor.download = previewFileName || previewTitle || 'resource'
    anchor.click()
  }

  const previewResource = async (row: ResourceItem) => {
    if (!canRequestResources) {
      message.error(isRootSession ? '请先在顶部选择目标 account/user' : '当前无权限访问资源')
      return
    }

    const fileName = resolveName(row)
    setPreviewOpen(true)
    setPreviewLoading(true)
    setPreviewTitle(fileName)
    setPreviewText('')
    setPreviewKind('unsupported')
    setPreviewMimeType('')
    setPreviewFileName(fileName)
    clearPreviewObjectUrl()

    try {
      if (isTextResource(row.uri)) {
        const content = await trpc.resources.read.query({ uri: row.uri, level: 'read' })
        setPreviewKind('text')
        setPreviewText(typeof content === 'string' ? content : '')
        return
      }

      const payload = await trpc.resources.download.query({ uri: row.uri })
      if (!payload) {
        throw new Error('下载响应为空')
      }

      const mime = (typeof payload.contentType === 'string' ? payload.contentType : 'application/octet-stream')
        .toLowerCase()
      const dataBase64 = typeof payload.dataBase64 === 'string' ? payload.dataBase64 : ''
      if (!dataBase64) {
        throw new Error('下载内容为空')
      }

      const blob = base64ToBlob(dataBase64, mime)
      const objectUrl = URL.createObjectURL(blob)
      objectUrlRef.current = objectUrl
      setPreviewFileName(typeof payload.fileName === 'string' && payload.fileName ? payload.fileName : fileName)
      setPreviewMimeType(mime)

      if (mime.startsWith('image/')) {
        setPreviewKind('image')
      } else if (mime.startsWith('audio/')) {
        setPreviewKind('audio')
      } else if (mime.startsWith('video/')) {
        setPreviewKind('video')
      } else if (mime === 'application/pdf') {
        setPreviewKind('pdf')
      } else {
        setPreviewKind('unsupported')
      }
    } catch (error) {
      closePreview()
      message.error(getErrorText(error, '预览资源失败'))
    } finally {
      setPreviewLoading(false)
    }
  }

  const renameResource = (row: ResourceItem) => {
    if (!canRequestResources) {
      message.error(isRootSession ? '请先在顶部选择目标 account/user' : '当前无权限访问资源')
      return
    }

    const previousName = resolveName(row)
    let nextName = previousName

    Modal.confirm({
      title: '重命名文件',
      content: (
        <Input
          autoFocus
          defaultValue={previousName}
          placeholder="请输入新文件名"
          onChange={(event) => {
            nextName = event.target.value
          }}
        />
      ),
      okText: '重命名',
      cancelText: '取消',
      onOk: async () => {
        const errorText = validateFileName(nextName, previousName)
        if (errorText) {
          message.error(errorText)
          throw new Error(errorText)
        }

        try {
          await trpc.resources.mv.mutate({
            fromUri: row.uri,
            toUri: toSiblingUri(row.uri, nextName.trim()),
          })
          message.success('重命名成功')
          await refreshCurrentDirectory()
        } catch (error) {
          message.error(getErrorText(error, '重命名失败'))
          throw error
        }
      },
    })
  }

  const removeResource = (row: ResourceItem) => {
    if (!canRequestResources) {
      message.error(isRootSession ? '请先在顶部选择目标 account/user' : '当前无权限访问资源')
      return
    }

    Modal.confirm({
      title: '删除文件',
      content: `确认删除 ${resolveName(row)} 吗？该操作不可撤销。`,
      okText: '删除',
      okType: 'danger',
      cancelText: '取消',
      onOk: async () => {
        try {
          await trpc.resources.rm.mutate({ uri: row.uri, recursive: false })
          message.success('删除成功')
          await refreshCurrentDirectory()
        } catch (error) {
          message.error(getErrorText(error, '删除失败'))
          throw error
        }
      },
    })
  }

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

              await refreshCurrentDirectory()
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
                    await refreshCurrentDirectory()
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
                width: 180,
                render: (_, row) => <Typography.Text type="secondary">{formatModTime(row.modTime)}</Typography.Text>,
              },
              {
                title: '操作',
                key: 'actions',
                width: 230,
                render: (_, row) => (
                  <Space size={8}>
                    <Button size="small" onClick={() => void previewResource(row)}>
                      预览
                    </Button>
                    <Button size="small" onClick={() => renameResource(row)}>
                      重命名
                    </Button>
                    <Button danger size="small" onClick={() => removeResource(row)}>
                      删除
                    </Button>
                  </Space>
                ),
              },
            ]}
          />
        </Card>
      </Flex>

      <Modal
        open={previewOpen}
        title={`预览：${previewTitle}`}
        width={900}
        destroyOnHidden
        onCancel={closePreview}
        footer={
          <Space>
            {objectUrlRef.current ? <Button onClick={handleDownloadPreview}>下载文件</Button> : null}
            <Button type="primary" onClick={closePreview}>
              关闭
            </Button>
          </Space>
        }
      >
        {previewLoading ? <Typography.Text>加载中...</Typography.Text> : null}

        {!previewLoading && previewKind === 'text' ? (
          <pre className="max-h-[62vh] overflow-auto rounded-md bg-slate-50 p-4 text-sm">{previewText}</pre>
        ) : null}

        {!previewLoading && previewKind === 'image' && objectUrlRef.current ? (
          <img alt={previewFileName || previewTitle} src={objectUrlRef.current} className="max-h-[62vh] w-full object-contain" />
        ) : null}

        {!previewLoading && previewKind === 'audio' && objectUrlRef.current ? (
          <audio controls src={objectUrlRef.current} className="w-full" />
        ) : null}

        {!previewLoading && previewKind === 'video' && objectUrlRef.current ? (
          <video controls src={objectUrlRef.current} className="max-h-[62vh] w-full" />
        ) : null}

        {!previewLoading && previewKind === 'pdf' && objectUrlRef.current ? (
          <iframe title={previewTitle} src={objectUrlRef.current} className="h-[62vh] w-full rounded-md border border-slate-200" />
        ) : null}

        {!previewLoading && previewKind === 'unsupported' ? (
          <Flex vertical gap={8}>
            <Typography.Text>当前文件类型暂不支持页内预览</Typography.Text>
            <Typography.Text type="secondary">MIME: {previewMimeType || '未知'}</Typography.Text>
          </Flex>
        ) : null}
      </Modal>
    </main>
  )
}
