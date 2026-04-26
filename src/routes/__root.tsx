import {
  HeadContent,
  Link,
  Scripts,
  createRootRoute,
  useLocation,
} from '@tanstack/react-router'
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools'
import { TanStackDevtools } from '@tanstack/react-devtools'
import { useEffect, useMemo } from 'react'
import 'antd/dist/reset.css'
import { useAdminRuntime, AdminRuntimeProvider } from '@/features/admin/admin-runtime'
import { useTenantUserStore } from '@/features/admin/tenantUserStore'
import Footer from '../components/Footer'
import { Button, Input, Select, Space, Tooltip, message } from 'antd'
import {
  BookOpen,
  CircleHelp,
  Cog,
  LayoutDashboard,
  MessageCircleQuestion,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Search,
  Upload,
} from 'lucide-react'
import { setTrpcScopeOverride } from '@/lib/trpcClient'

import '../styles.css'

const THEME_INIT_SCRIPT = `(function(){try{var stored=window.localStorage.getItem('theme');var mode=(stored==='light'||stored==='dark'||stored==='auto')?stored:'auto';var prefersDark=window.matchMedia('(prefers-color-scheme: dark)').matches;var resolved=mode==='auto'?(prefersDark?'dark':'light'):mode;var root=document.documentElement;root.classList.remove('light','dark');root.classList.add(resolved);if(mode==='auto'){root.removeAttribute('data-theme')}else{root.setAttribute('data-theme',mode)}root.style.colorScheme=resolved;}catch(e){}})();`

export const Route = createRootRoute({
  head: () => ({
    meta: [
      {
        charSet: 'utf-8',
      },
      {
        name: 'viewport',
        content: 'width=device-width, initial-scale=1',
      },
      {
        title: 'OpenViking Admin Console',
      },
    ],
  }),
  shellComponent: RootDocument,
})

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <AdminRuntimeProvider>
      <RootShell>{children}</RootShell>
    </AdminRuntimeProvider>
  )
}

function RootShell({ children }: { children: React.ReactNode }) {
  const location = useLocation()
  const { session, clearSession } = useAdminRuntime()
  const accounts = useTenantUserStore((state) => state.accounts)
  const usersByAccount = useTenantUserStore((state) => state.usersByAccount)
  const selectedAccountId = useTenantUserStore((state) => state.selectedAccountId)
  const selectedUserId = useTenantUserStore((state) => state.selectedUserId)
  const tenantLoading = useTenantUserStore((state) => state.loading)
  const tenantError = useTenantUserStore((state) => state.error)
  const hydrateTenantUsers = useTenantUserStore((state) => state.hydrate)
  const selectTenantUser = useTenantUserStore((state) => state.selectTenantUser)
  const clearTenantUsers = useTenantUserStore((state) => state.clear)
  const isLogin = location.pathname.startsWith('/login')
  const enabledItems = useMemo(
    () => [
      { key: 'dashboard', label: '仪表盘', to: '/dashboard' as const, icon: LayoutDashboard },
      { key: 'knowledge-base', label: '知识库', to: '/knowledge-base' as const, icon: BookOpen },
      { key: 'upload', label: '上传', to: '/upload' as const, icon: Upload },
      { key: 'chat', label: 'AI 问答', to: '/chat' as const, icon: MessageCircleQuestion },
      { key: 'permissions', label: '权限管理', to: '/admin' as const, icon: ShieldCheck },
    ],
    [],
  )
  const disabledItems = useMemo(
    () => [
      { key: 'model', label: '模型配置', icon: SlidersHorizontal },
      { key: 'openclaw', label: 'OpenClaw 集成', icon: Cog },
    ],
    [],
  )

  const activeKey = useMemo(() => {
    if (location.pathname.startsWith('/dashboard') || location.pathname.startsWith('/system')) {
      return 'dashboard'
    }
    if (location.pathname.startsWith('/upload')) {
      return 'upload'
    }
    if (location.pathname.startsWith('/admin')) {
      return 'permissions'
    }
    if (location.pathname.startsWith('/chat')) {
      return 'chat'
    }
    if (location.pathname.startsWith('/knowledge-base') || location.pathname.startsWith('/resources')) {
      return 'knowledge-base'
    }
    return ''
  }, [location.pathname])

  const tenantUserOptions = useMemo(
    () =>
      accounts.flatMap((account) =>
        (usersByAccount[account.account_id] ?? []).map((user) => ({
          value: `${account.account_id}::${user.user_id}`,
          label: `${account.account_id} / ${user.user_id}`,
        })),
      ),
    [accounts, usersByAccount],
  )

  const selectedTenantValue =
    selectedAccountId && selectedUserId ? `${selectedAccountId}::${selectedUserId}` : undefined
  const showRootTenantSelector = Boolean(
    session?.role === 'root' &&
      (location.pathname.startsWith('/resources') ||
        location.pathname.startsWith('/knowledge-base') ||
        location.pathname.startsWith('/upload') ||
        location.pathname.startsWith('/chat')),
  )

  useEffect(() => {
    if (session?.role !== 'root') {
      clearTenantUsers()
      setTrpcScopeOverride(null)
      return
    }

    void hydrateTenantUsers()
  }, [clearTenantUsers, hydrateTenantUsers, session?.role])

  useEffect(() => {
    if (session?.role !== 'root') {
      setTrpcScopeOverride(null)
      return
    }

    if (!selectedAccountId || !selectedUserId) {
      setTrpcScopeOverride(null)
      return
    }

    setTrpcScopeOverride({
      accountId: selectedAccountId,
      userId: selectedUserId,
    })
  }, [selectedAccountId, selectedUserId, session?.role])

  useEffect(() => {
    return () => {
      setTrpcScopeOverride(null)
    }
  }, [])

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <HeadContent />
      </head>
      <body className="font-sans antialiased [overflow-wrap:anywhere] selection:bg-[rgba(79,184,178,0.24)]">
        {isLogin ? (
          <main className="h-dvh w-full overflow-hidden">{children}</main>
        ) : (
          <div className="app-shell">
            <aside className="app-sider flex">
              <div className="app-sider-brand">
                <span className="app-sider-dot" />
                <div>
                  <div className="app-sider-brand-main">Team Context Hub</div>
                  <div className="app-sider-brand-sub">WORKFORCE INTELLIGENCE</div>
                </div>
              </div>
              <nav className="app-sider-nav">
                {enabledItems.map((item) => (
                  <Link
                    key={item.key}
                    to={item.to}
                    className={`app-sider-link ${activeKey === item.key ? 'is-active' : ''}`}
                  >
                    <item.icon size={18} />
                    {item.label}
                  </Link>
                ))}
                {disabledItems.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className="app-sider-link app-sider-link-disabled"
                    onClick={() => message.info('该功能待实现')}
                  >
                    <item.icon size={18} />
                    {item.label}
                  </button>
                ))}
              </nav>

              {(location.pathname.startsWith('/admin') ||
                location.pathname.startsWith('/dashboard') ||
                location.pathname.startsWith('/system') ||
                location.pathname.startsWith('/resources') ||
                location.pathname.startsWith('/knowledge-base') ||
                location.pathname.startsWith('/upload') ||
                location.pathname.startsWith('/chat')) &&
              session ? (
                <div className="app-sider-bottom">
                  <div className="app-user-chip">用户会话已连接</div>
                  <Button danger block onClick={clearSession}>
                    退出管理会话
                  </Button>
                </div>
              ) : null}
            </aside>

            <div className="app-main">
              <header className="app-topbar">
                <div className="app-topbar-left">
                  <Input
                    placeholder="搜索..."
                    className="app-topbar-search"
                    prefix={<Search size={16} className="text-slate-400" />}
                  />
                </div>
                <div className="app-topbar-right">
                  {showRootTenantSelector ? (
                    <Space>
                      <Select
                        showSearch
                        className="min-w-[260px]"
                        placeholder="选择目标用户"
                        value={selectedTenantValue}
                        loading={tenantLoading}
                        options={tenantUserOptions}
                        onChange={(value) => {
                          const [accountId, userId] = value.split('::')
                          if (!accountId || !userId) {
                            return
                          }
                          selectTenantUser(accountId, userId)
                        }}
                        notFoundContent={tenantLoading ? '加载中...' : '暂无可选用户'}
                      />
                      <Button
                        icon={<RefreshCw size={14} />}
                        loading={tenantLoading}
                        onClick={() => {
                          void hydrateTenantUsers()
                        }}
                      >
                        刷新用户
                      </Button>
                    </Space>
                  ) : null}
                  <Tooltip title="帮助">
                    <button type="button" className="app-topbar-icon-btn">
                      <CircleHelp size={18} />
                    </button>
                  </Tooltip>
                </div>
              </header>
              {showRootTenantSelector && !selectedTenantValue ? (
                <div className="px-5 pt-4 text-sm text-amber-700">ROOT 请先选择目标 account/user</div>
              ) : null}
              {showRootTenantSelector && tenantError ? (
                <div className="px-5 pt-2 text-sm text-red-600">{tenantError}</div>
              ) : null}

              <div className="app-content">{children}</div>
              <Footer />
            </div>
          </div>
        )}

        <TanStackDevtools
          config={{
            position: 'bottom-right',
          }}
          plugins={[
            {
              name: 'Tanstack Router',
              render: <TanStackRouterDevtoolsPanel />,
            },
          ]}
        />
        <Scripts />
      </body>
    </html>
  )
}
