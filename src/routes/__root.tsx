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
import { Button } from 'antd'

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

  const navItems = useMemo(
    () =>
      !session
        ? []
        : session.role === 'root'
        ? [
            { key: 'admin', label: 'Admin', to: '/admin/accounts' as const },
            { key: 'system', label: 'System', to: '/system' as const },
            { key: 'resources', label: 'Resources', to: '/resources' as const },
          ]
        : [{ key: 'resources', label: 'Resources', to: '/resources' as const }],
    [session],
  )

  const activeKey = useMemo(() => {
    if (location.pathname.startsWith('/resources')) {
      return 'resources'
    }
    if (location.pathname.startsWith('/system')) {
      return 'system'
    }
    return 'admin'
  }, [location.pathname])

  const pageTitle = useMemo(() => {
    if (location.pathname.startsWith('/login')) {
      return 'Sign In'
    }
    if (location.pathname.startsWith('/resources')) {
      return 'Resources Workspace'
    }
    if (location.pathname.startsWith('/system')) {
      return 'System Monitoring'
    }
    return 'Administration'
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
                OpenViking Console
              </div>
              <nav className="app-sider-nav">
                {navItems.map((item) => (
                  <Link
                    key={item.key}
                    to={item.to}
                    className={`app-sider-link ${activeKey === item.key ? 'is-active' : ''}`}
                  >
                    {item.label}
                  </Link>
                ))}
              </nav>

              {(location.pathname.startsWith('/admin') ||
                location.pathname.startsWith('/system') ||
                location.pathname.startsWith('/resources')) &&
              session ? (
                <div className="app-sider-bottom">
                  <Button danger block onClick={clearSession}>
                    退出管理会话
                  </Button>
                </div>
              ) : null}
            </aside>

            <div className="app-main">
              <header className="app-topbar">
                <div className="app-topbar-left">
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
