import { useMemo, useState, type ReactNode } from 'react'
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Flex,
  Input,
  Select,
  Space,
  Typography,
  Upload,
  message,
} from 'antd'
import type { UploadFile } from 'antd/es/upload/interface'
import { Navigate } from '@tanstack/react-router'
import { useRequest } from 'ahooks'
import { FileUp, File, FileText, FileCode2, FileType2 } from 'lucide-react'
import { useResourceAccess } from '@/features/resources/useResourceAccess'
import { getErrorText, trpc } from '@/lib/trpcClient'

interface ResourceItem {
  name?: string
  uri: string
  isDir: boolean
  size?: number
}

const RESOURCE_ROOT = 'viking://resources/'

type UploadState = 'idle' | 'uploading' | 'success' | 'error'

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

export function UploadPage() {
  const {
    session,
    isRootSession,
    canAccessResources,
    rootScope,
    rootScopeDraft,
    setRootScopeDraft,
    applyRootScope,
    clearRootScope,
  } = useResourceAccess()
  const [fileList, setFileList] = useState<UploadFile[]>([])
  const [targetFolder, setTargetFolder] = useState(RESOURCE_ROOT)
  const [targetFolderInput, setTargetFolderInput] = useState(RESOURCE_ROOT)
  const [autoImport, setAutoImport] = useState(true)
  const [generateSummary, setGenerateSummary] = useState(false)
  const [statusMap, setStatusMap] = useState<Record<string, { state: UploadState; error?: string }>>({})

  const directoryRequest = useRequest(
    async () => {
      if (!canAccessResources) {
        return []
      }

      return trpc.resources.ls.query({
        uri: RESOURCE_ROOT,
        recursive: true,
        simple: false,
      })
    },
    {
      refreshDeps: [canAccessResources],
      onError: (error) => message.error(getErrorText(error, '读取目录失败')),
      onSuccess: (items) => {
        if (!items?.some((item) => item.uri === targetFolder)) {
          setTargetFolder(RESOURCE_ROOT)
          setTargetFolderInput(RESOURCE_ROOT)
        }
      },
    },
  )

  const folderOptions = useMemo(() => {
    const dirs = (directoryRequest.data ?? []).filter((item: ResourceItem) => item.isDir)
    const base = [{ label: RESOURCE_ROOT, value: RESOURCE_ROOT }]
    const dynamic = dirs.map((dir: ResourceItem) => ({
      label: dir.name?.trim() || dir.uri,
      value: dir.uri,
    }))
    return [...base, ...dynamic]
  }, [directoryRequest.data])

  const uploadRequest = useRequest(
    async () => {
      if (!canAccessResources) {
        throw new Error('请先设置可访问范围')
      }

      if (!fileList.length) {
        throw new Error('请至少选择一个文件')
      }

      if (!targetFolder.startsWith('viking://')) {
        throw new Error('目标目录必须以 viking:// 开头')
      }

      const nextStatus: Record<string, { state: UploadState; error?: string }> = {}
      for (const file of fileList) {
        nextStatus[file.uid] = { state: 'idle' }
      }
      setStatusMap(nextStatus)

      for (const file of fileList) {
        if (!file.originFileObj) {
          setStatusMap((previous) => ({
            ...previous,
            [file.uid]: { state: 'error', error: '文件对象不存在' },
          }))
          continue
        }

        setStatusMap((previous) => ({ ...previous, [file.uid]: { state: 'uploading' } }))

        try {
          const origin = file.originFileObj as File
          const dataBase64 = await fileToBase64(origin)

          await trpc.resources.addFromUpload.mutate({
            fileName: origin.name,
            mimeType: origin.type || undefined,
            dataBase64,
            to: targetFolder,
            wait: autoImport,
            timeout: undefined,
          })

          setStatusMap((previous) => ({ ...previous, [file.uid]: { state: 'success' } }))
        } catch (error) {
          setStatusMap((previous) => ({
            ...previous,
            [file.uid]: { state: 'error', error: getErrorText(error, '上传失败') },
          }))
        }
      }
    },
    {
      manual: true,
      onSuccess: () => {
        message.success(generateSummary ? '上传完成（摘要配置仅前端占位）' : '上传完成')
      },
      onError: (error) => message.error(getErrorText(error, '上传失败')),
    },
  )

  if (!session) {
    return <Navigate to="/login" />
  }

  return (
    <main className="upload-page h-full w-full overflow-y-auto px-5 py-5">
      {isRootSession ? (
        <Card className="kb-scope-card mb-4" variant="outlined">
          <Flex vertical gap={12}>
            <Alert
              type={canAccessResources ? 'success' : 'warning'}
              showIcon
              message={canAccessResources ? '已应用租户范围' : 'ROOT 访问前请先设置租户范围'}
              description={
                canAccessResources
                  ? `当前范围：${rootScope?.accountId}/${rootScope?.userId}`
                  : '访问资源接口需要 account_id 与 user_id'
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
                  const scope = applyRootScope()
                  if (!scope) {
                    message.error('请填写 account_id 和 user_id')
                    return
                  }
                  await directoryRequest.refreshAsync()
                }}
              >
                应用范围
              </Button>
              <Button
                onClick={() => {
                  clearRootScope()
                  setFileList([])
                  setStatusMap({})
                }}
              >
                清空范围
              </Button>
            </Space>
          </Flex>
        </Card>
      ) : null}

      <Typography.Title level={2} className="!mb-1">
        上传文档
      </Typography.Title>
      <Typography.Paragraph className="!mb-6 text-[15px] !text-slate-500">
        将业务资料整合进团队上下文中心，提升 AI 问答精度。
      </Typography.Paragraph>

      <Flex gap={16} align="stretch" wrap>
        <Card className="upload-dropzone-card flex-1" variant="outlined">
          <Upload.Dragger
            multiple
            beforeUpload={() => false}
            fileList={fileList}
            onChange={(info) => setFileList(info.fileList)}
            className="upload-dropzone"
            disabled={!canAccessResources || uploadRequest.loading}
          >
            <div className="upload-dropzone-icon">
              <FileUp size={36} />
            </div>
            <Typography.Title level={3} className="!mb-2 !mt-5">
              拖拽文件到此处，或点击上传
            </Typography.Title>
            <Typography.Text type="secondary">支持任意类型文件，具体限制由后端控制</Typography.Text>
            <Space className="mt-4" wrap>
              <TagLabel icon={<FileText size={14} />} text="PDF" />
              <TagLabel icon={<File size={14} />} text="DOCX" />
              <TagLabel icon={<FileCode2 size={14} />} text="TXT" />
              <TagLabel icon={<FileType2 size={14} />} text="MARKDOWN" />
            </Space>
          </Upload.Dragger>

          <div className="upload-status-list mt-4">
            {fileList.map((file) => {
              const status = statusMap[file.uid]?.state ?? 'idle'
              const text =
                status === 'success'
                  ? '上传成功'
                  : status === 'uploading'
                    ? '上传中'
                    : status === 'error'
                      ? statusMap[file.uid]?.error ?? '上传失败'
                      : '待上传'

              return (
                <Flex key={file.uid} justify="space-between" className="upload-status-row">
                  <Typography.Text>{file.name}</Typography.Text>
                  <Typography.Text
                    type={status === 'error' ? 'danger' : status === 'success' ? 'success' : 'secondary'}
                  >
                    {text}
                  </Typography.Text>
                </Flex>
              )
            })}
          </div>
        </Card>

        <Flex vertical gap={16} className="w-full xl:w-[380px]">
          <Card className="upload-setting-card" variant="outlined">
            <Typography.Title level={3} className="!mb-5">
              导入设置
            </Typography.Title>
            <Typography.Text strong className="mb-2 block">
              目标文件夹
            </Typography.Text>
            <Select
              showSearch
              value={targetFolder}
              className="w-full"
              options={folderOptions}
              onSelect={(value) => {
                setTargetFolder(value)
                setTargetFolderInput(value)
              }}
            />
            <Input
              value={targetFolderInput}
              className="mt-2"
              onChange={(event) => setTargetFolderInput(event.target.value)}
              onBlur={() => setTargetFolder(targetFolderInput.trim() || RESOURCE_ROOT)}
              placeholder="viking://resources/path/"
            />

            <Checkbox
              checked={autoImport}
              onChange={(event) => setAutoImport(event.target.checked)}
              className="mt-6"
            >
              <Typography.Text strong>上传后自动导入 OpenViking</Typography.Text>
              <div className="text-sm text-slate-500">立即同步至分布式向量数据库</div>
            </Checkbox>

            <Checkbox
              checked={generateSummary}
              onChange={(event) => setGenerateSummary(event.target.checked)}
              className="mt-4"
            >
              <Typography.Text strong>导入完成后生成摘要</Typography.Text>
              <div className="text-sm text-slate-500">当前为前端占位配置，暂不调用后端摘要接口</div>
            </Checkbox>
          </Card>

          <Card className="upload-tip-card" variant="outlined">
            <Typography.Title level={4} className="!mb-2 !text-blue-700">
              批量上传提示
            </Typography.Title>
            <Typography.Paragraph className="!mb-0 !text-blue-700">
              本页支持批量上传，系统会按队列顺序逐个提交到资源导入接口。
            </Typography.Paragraph>
          </Card>
        </Flex>
      </Flex>

      <div className="upload-bottom-bar">
        <Typography.Text>已选择 {fileList.length} 个文件</Typography.Text>
        <Space>
          <Button
            onClick={() => {
              setFileList([])
              setStatusMap({})
            }}
            disabled={uploadRequest.loading}
          >
            取消
          </Button>
          <Button
            type="primary"
            loading={uploadRequest.loading}
            onClick={() => uploadRequest.run()}
            disabled={!canAccessResources || !fileList.length}
          >
            上传并导入
          </Button>
        </Space>
      </div>
    </main>
  )
}

function TagLabel({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <span className="upload-type-tag">
      {icon}
      {text}
    </span>
  )
}
