import { useEffect, useMemo, useState } from 'react'
import {
  Button,
  Card,
  Empty,
  Input,
  Segmented,
  Space,
  Tag,
  Typography,
  message,
} from 'antd'
import { Navigate, createFileRoute } from '@tanstack/react-router'
import {
  Bot,
  History,
  MessageCircle,
  Plus,
  Search,
  SendHorizonal,
  Sparkles,
} from 'lucide-react'
import { useAdminRuntime } from '@/features/admin/admin-runtime'
import { getErrorText, trpc } from '@/lib/trpcClient'

type RetrievalMode = 'search' | 'find'
type ChatRole = 'user' | 'assistant'

interface ChatReference {
  id: string
  contextType: string
  uri: string
  abstract: string
  score: number
  matchReason: string
}

interface ChatMessage {
  id: string
  role: ChatRole
  content: string
  createdAt: number
}

interface ChatSession {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  mode: RetrievalMode
  messages: ChatMessage[]
  references: ChatReference[]
}

const STORAGE_KEY = 'openviking.chat.sessions.v1'

export const Route = createFileRoute('/chat')({
  component: ChatPage,
})

function createId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

function createNewSession(): ChatSession {
  const now = Date.now()
  return {
    id: createId(),
    title: '新对话',
    createdAt: now,
    updatedAt: now,
    mode: 'search',
    messages: [],
    references: [],
  }
}

function toText(value: unknown, fallback = '') {
  return typeof value === 'string' ? value : fallback
}

function toNumber(value: unknown, fallback = 0) {
  const num = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(num) ? num : fallback
}

function normalizeContexts(
  contexts: unknown[] | undefined,
  contextType: 'resource' | 'memory' | 'skill',
): ChatReference[] {
  if (!Array.isArray(contexts)) {
    return []
  }

  return contexts.map((raw, index) => {
    const row = (raw ?? {}) as Record<string, unknown>
    return {
      id: `${contextType}-${index}-${createId()}`,
      contextType: toText(row.context_type, contextType),
      uri: toText(row.uri, '-'),
      abstract: toText(row.abstract, '无摘要'),
      score: toNumber(row.score, 0),
      matchReason: toText(row.match_reason, ''),
    }
  })
}

function buildAssistantContent(input: {
  mode: RetrievalMode
  total: number
  resources: ChatReference[]
  allRefs: ChatReference[]
}) {
  const lines: string[] = ['检索结果摘要']
  const source = input.resources.length > 0 ? input.resources : input.allRefs
  const top = source.slice(0, 3)

  if (!top.length) {
    lines.push('未检索到相关内容，请尝试更具体关键词或缩小范围。')
    lines.push(`模式: ${input.mode} · 命中: 0`)
    return lines.join('\n\n')
  }

  top.forEach((item, idx) => {
    lines.push(`${idx + 1}. ${item.abstract || '无摘要'}`)
  })
  lines.push(`模式: ${input.mode} · 命中: ${input.total}`)

  return lines.join('\n\n')
}

function isSameDay(timestamp: number, target: Date) {
  const date = new Date(timestamp)
  return (
    date.getFullYear() === target.getFullYear() &&
    date.getMonth() === target.getMonth() &&
    date.getDate() === target.getDate()
  )
}

function getSessionBucketLabel(timestamp: number) {
  const now = new Date()
  if (isSameDay(timestamp, now)) {
    return 'Today'
  }

  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (isSameDay(timestamp, yesterday)) {
    return 'Yesterday'
  }

  return 'Earlier'
}

function ChatPage() {
  const { session } = useAdminRuntime()
  const [sessions, setSessions] = useState<ChatSession[]>([])
  const [activeSessionId, setActiveSessionId] = useState<string>('')
  const [historySearch, setHistorySearch] = useState('')
  const [inputValue, setInputValue] = useState('')
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }

    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      const initial = createNewSession()
      setSessions([initial])
      setActiveSessionId(initial.id)
      return
    }

    try {
      const parsed = JSON.parse(raw) as ChatSession[]
      if (!Array.isArray(parsed) || parsed.length === 0) {
        const initial = createNewSession()
        setSessions([initial])
        setActiveSessionId(initial.id)
        return
      }
      const ordered = [...parsed].sort((a, b) => b.updatedAt - a.updatedAt)
      setSessions(ordered)
      setActiveSessionId(ordered[0]?.id ?? '')
    } catch {
      const initial = createNewSession()
      setSessions([initial])
      setActiveSessionId(initial.id)
    }
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }
    if (!sessions.length) {
      return
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions))
  }, [sessions])

  const activeSession = useMemo(
    () => sessions.find((item) => item.id === activeSessionId),
    [activeSessionId, sessions],
  )

  const filteredSessions = useMemo(() => {
    const keyword = historySearch.trim().toLowerCase()
    if (!keyword) {
      return sessions
    }
    return sessions.filter((item) => item.title.toLowerCase().includes(keyword))
  }, [historySearch, sessions])

  const groupedSessions = useMemo(() => {
    const map = new Map<string, ChatSession[]>()
    for (const item of filteredSessions) {
      const label = getSessionBucketLabel(item.updatedAt)
      const list = map.get(label) ?? []
      list.push(item)
      map.set(label, list)
    }

    return ['Today', 'Yesterday', 'Earlier']
      .filter((label) => (map.get(label)?.length ?? 0) > 0)
      .map((label) => ({
        label,
        items: (map.get(label) ?? []).sort((a, b) => b.updatedAt - a.updatedAt),
      }))
  }, [filteredSessions])

  const createConversation = () => {
    const next = createNewSession()
    setSessions((prev) => [next, ...prev])
    setActiveSessionId(next.id)
    setInputValue('')
  }

  const updateSession = (sessionId: string, updater: (prev: ChatSession) => ChatSession) => {
    setSessions((prev) =>
      prev
        .map((item) => (item.id === sessionId ? updater(item) : item))
        .sort((a, b) => b.updatedAt - a.updatedAt),
    )
  }

  const sendMessage = async () => {
    if (!activeSession || sending) {
      return
    }

    const query = inputValue.trim()
    if (!query) {
      return
    }

    const userMessage: ChatMessage = {
      id: createId(),
      role: 'user',
      content: query,
      createdAt: Date.now(),
    }

    const now = Date.now()
    updateSession(activeSession.id, (prev) => ({
      ...prev,
      title: prev.title === '新对话' ? query.slice(0, 16) : prev.title,
      messages: [...prev.messages, userMessage],
      updatedAt: now,
    }))

    setInputValue('')
    setSending(true)

    try {
      const payload = {
        query,
        limit: 10,
      }

      const result =
        activeSession.mode === 'search'
          ? await trpc.retrieval.search.query({ ...payload, session_id: activeSession.id })
          : await trpc.retrieval.find.query(payload)

      const resultRecord = (result ?? {}) as Record<string, unknown>
      const refs = [
        ...normalizeContexts(resultRecord.resources as unknown[], 'resource'),
        ...normalizeContexts(resultRecord.memories as unknown[], 'memory'),
        ...normalizeContexts(resultRecord.skills as unknown[], 'skill'),
      ]
      const resources = refs.filter((item) => item.contextType === 'resource')
      const total = toNumber(resultRecord.total, refs.length)
      const content = buildAssistantContent({
        mode: activeSession.mode,
        total,
        resources,
        allRefs: refs,
      })
      const assistantMessage: ChatMessage = {
        id: createId(),
        role: 'assistant',
        content,
        createdAt: Date.now(),
      }

      updateSession(activeSession.id, (prev) => ({
        ...prev,
        messages: [...prev.messages, assistantMessage],
        references: refs,
        updatedAt: Date.now(),
      }))
    } catch (error) {
      const errorText = getErrorText(error, '检索失败')
      message.error(errorText)
      const assistantMessage: ChatMessage = {
        id: createId(),
        role: 'assistant',
        content: `检索失败：${errorText}`,
        createdAt: Date.now(),
      }
      updateSession(activeSession.id, (prev) => ({
        ...prev,
        messages: [...prev.messages, assistantMessage],
        updatedAt: Date.now(),
      }))
    } finally {
      setSending(false)
    }
  }

  if (!session) {
    return <Navigate to="/login" />
  }

  return (
    <main className="h-full w-full overflow-hidden bg-slate-50">
      <div className="flex h-full">
        <section className="w-80 shrink-0 border-r border-slate-200 bg-white">
          <div className="border-b border-slate-200 p-4">
            <div className="mb-4 flex items-center justify-between">
              <Typography.Title level={3} className="!mb-0">
                AI 问答
              </Typography.Title>
              <Button type="primary" icon={<Plus size={16} />} onClick={createConversation}>
                新建对话
              </Button>
            </div>
            <Input
              allowClear
              value={historySearch}
              onChange={(event) => setHistorySearch(event.target.value)}
              placeholder="搜索历史..."
              prefix={<Search size={14} />}
            />
          </div>

          <div className="h-[calc(100%-101px)] overflow-y-auto p-3">
            {groupedSessions.map((group) => (
              <div key={group.label} className="mb-4">
                <div className="px-2 pb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {group.label}
                </div>
                <div className="space-y-1">
                  {group.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveSessionId(item.id)}
                      className={`w-full rounded-lg border px-3 py-2 text-left text-sm transition ${
                        item.id === activeSessionId
                          ? 'border-blue-200 bg-blue-50 text-blue-700'
                          : 'border-transparent text-slate-600 hover:border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <MessageCircle size={16} />
                        <span className="truncate font-medium">{item.title}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="flex min-w-0 flex-1 flex-col border-r border-slate-200">
          <div className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3">
            <Space>
              <Segmented<RetrievalMode>
                value={activeSession?.mode ?? 'search'}
                options={[
                  { label: 'search', value: 'search' },
                  { label: 'find', value: 'find' },
                ]}
                onChange={(value) => {
                  if (!activeSession) {
                    return
                  }
                  updateSession(activeSession.id, (prev) => ({
                    ...prev,
                    mode: value,
                    updatedAt: Date.now(),
                  }))
                }}
              />
              <Tag icon={<History size={12} />}>会话内本地历史</Tag>
            </Space>
          </div>

          <div className="flex-1 overflow-y-auto p-6">
            {!activeSession?.messages.length ? (
              <div className="flex h-full items-center justify-center">
                <Empty description="开始输入问题，系统将基于检索结果生成摘要回答" />
              </div>
            ) : (
              <div className="space-y-6">
                {activeSession.messages.map((item) => (
                  <div key={item.id} className={item.role === 'user' ? 'flex justify-end' : 'flex justify-start gap-3'}>
                    {item.role === 'assistant' ? (
                      <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded bg-blue-600 text-white">
                        <Bot size={16} />
                      </div>
                    ) : null}
                    <div
                      className={`max-w-[80%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm shadow-sm ${
                        item.role === 'user'
                          ? 'rounded-tr-none bg-blue-600 text-white'
                          : 'rounded-tl-none border border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      {item.content}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-slate-200 bg-white p-4">
            <div className="relative">
              <Input.TextArea
                value={inputValue}
                onChange={(event) => setInputValue(event.target.value)}
                placeholder="输入您的问题..."
                autoSize={{ minRows: 2, maxRows: 6 }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    void sendMessage()
                  }
                }}
              />
              <Button
                type="primary"
                icon={<SendHorizonal size={16} />}
                className="!absolute bottom-2 right-2"
                loading={sending}
                onClick={() => {
                  void sendMessage()
                }}
              />
            </div>
            <div className="mt-2 text-center text-xs text-slate-400">
              按 Enter 发送，Shift + Enter 换行
            </div>
          </div>
        </section>

        <section className="w-[360px] shrink-0 bg-slate-100/80 p-4">
          <div className="mb-4 flex items-center gap-2">
            <Sparkles size={18} className="text-blue-600" />
            <Typography.Title level={4} className="!mb-0">
              来源引用
            </Typography.Title>
          </div>

          <div className="h-[calc(100%-40px)] space-y-3 overflow-y-auto">
            {activeSession?.references.length ? (
              activeSession.references.map((item) => (
                <Card key={item.id} size="small" className="border border-slate-200">
                  <div className="mb-2 flex items-center justify-between">
                    <Tag>{item.contextType.toUpperCase()}</Tag>
                    <span className="text-xs font-semibold text-slate-500">
                      {Math.round(item.score * 100)}%
                    </span>
                  </div>
                  <Typography.Text strong className="block truncate">
                    {item.uri}
                  </Typography.Text>
                  <Typography.Paragraph className="!mt-2 !mb-0 !text-slate-600" ellipsis={{ rows: 3 }}>
                    {item.abstract}
                  </Typography.Paragraph>
                </Card>
              ))
            ) : (
              <Empty description="暂无引用来源" />
            )}
          </div>
        </section>
      </div>
    </main>
  )
}
