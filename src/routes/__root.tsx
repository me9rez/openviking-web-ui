import {
  HeadContent,
  Link,
  Scripts,
  createRootRoute,
  useLocation,
} from '@tanstack/react-router'
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools'
import { TanStackDevtools } from '@tanstack/react-devtools'
import { useMemo } from 'react'
import 'antd/dist/reset.css'
import { useAdminRuntime, AdminRuntimeProvider } from '@/features/admin/admin-runtime'
import Footer from '../components/Footer'
import { Button, Input, Tooltip, message } from 'antd'
import {
  Bell,
  BookOpen,
  CircleHelp,
  Cog,
  LayoutDashboard,
  MessageCircleQuestion,
  ShieldCheck,
  SlidersHorizontal,
  Search,
  Upload,
} from 'lucide-react'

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
  const isLogin = location.pathname.startsWith('/login')
  const enabledItems = useMemo(
    () => [
      { key: 'knowledge-base', label: '知识库', to: '/knowledge-base' as const, icon: BookOpen },
      { key: 'upload', label: '上传', to: '/upload' as const, icon: Upload },
    ],
    [],
  )
  const disabledItems = useMemo(
    () => [
      { key: 'dashboard', label: '仪表盘', icon: LayoutDashboard },
      { key: 'qa', label: 'AI 问答', icon: MessageCircleQuestion },
      { key: 'permissions', label: '权限管理', icon: ShieldCheck },
      { key: 'model', label: '模型配置', icon: SlidersHorizontal },
      { key: 'openclaw', label: 'OpenClaw 集成', icon: Cog },
    ],
    [],
  )

  const activeKey = useMemo(() => {
    if (location.pathname.startsWith('/upload')) {
      return 'upload'
    }
    if (location.pathname.startsWith('/knowledge-base') || location.pathname.startsWith('/resources')) {
      return 'knowledge-base'
    }
    return ''
  }, [location.pathname])

  const pageTitle = useMemo(() => {
    if (location.pathname.startsWith('/login')) {
      return '登录'
    }
    if (location.pathname.startsWith('/knowledge-base') || location.pathname.startsWith('/resources')) {
      return '知识库'
    }
    if (location.pathname.startsWith('/upload')) {
      return '上传文档'
    }
    return 'OpenViking 控制台'
  }, [location.pathname])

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
                location.pathname.startsWith('/system') ||
                location.pathname.startsWith('/resources') ||
                location.pathname.startsWith('/knowledge-base') ||
                location.pathname.startsWith('/upload')) &&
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
                  <Tooltip title="通知">
                    <button type="button" className="app-topbar-icon-btn">
                      <Bell size={18} />
                    </button>
                  </Tooltip>
                  <Tooltip title="帮助">
                    <button type="button" className="app-topbar-icon-btn">
                      <CircleHelp size={18} />
                    </button>
                  </Tooltip>
                  <h1 className="app-page-title">{pageTitle}</h1>
                </div>
              </header>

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
