# 仓库指南

## 项目结构与模块组织
本仓库基于 TanStack Start + React + TypeScript。
- `src/routes/`：文件路由模块（如 `index.tsx`、`about.tsx`、`__root.tsx`）。
- `src/components/`：可复用 UI 组件（如 `Header.tsx`、`Footer.tsx`、`ThemeToggle.tsx`）。
- `src/router.tsx`、`src/routeTree.gen.ts`：路由创建与生成文件。
- `src/styles.css`：全局样式、Tailwind v4 引入和主题变量。
- `public/`：静态资源（favicon、manifest、robots 等）。

从 `src` 导入时，优先使用 `@/*` 路径别名（见 `tsconfig.json`）。

## 构建、测试与开发命令
- `pnpm install`：安装依赖。
- `pnpm dev`：启动本地开发服务（端口 `3000`）。
- `pnpm build`：执行 Vite 生产构建。
- `pnpm preview`：本地预览构建产物。
- `pnpm test`：运行 Vitest 测试（单次）。
- `pnpm typecheck`：运行 typescript 类型检查。

可选类型检查（当前无独立脚本）：
- `pnpm exec tsc --noEmit`

## 代码风格与命名规范
- 技术栈：TypeScript + TSX（开启 `strict`）。
- 组件库统一使用 `antd`（Ant Design），新增界面优先复用现有 antd 组件能力。
- 工具函数库统一使用 `es-toolkit`，不要新增 `lodash` 依赖；如有旧 `lodash` 用法，优先逐步迁移。
- 通用 Hook 库统一使用 `ahooks`，优先复用成熟 Hook，避免重复造轮子。
- 保持现有风格：2 空格缩进、单引号、尽量不加分号。
- 组件文件与导出使用 `PascalCase`（如 `ThemeToggle.tsx`）。
- 路由文件使用小写并与 URL 段一致（如 `about.tsx`）。
- 样式优先使用 Tailwind 工具类，公共设计令牌放在 `src/styles.css`。
- 图标库优先使用lucide-react
- 全局状态管理优先使用zustand


## 测试规范
- 测试框架：Vitest + Testing Library（`@testing-library/react`、`jsdom`）。
- 测试文件命名：`*.test.ts(x)` 或 `*.spec.ts(x)`，建议与被测模块相邻。
- 重点覆盖：路由渲染、导航行为、组件交互。
- 提交 PR 前至少执行一次 `pnpm test`。

## 提交与 Pull Request 规范
- 现有提交历史采用 Conventional Commits（如 `feat:`）；请继续使用 `feat:`、`fix:`、`chore:` 等前缀。
- 单次提交保持聚焦，信息清晰可读。
- PR 应包含：
  - 变更内容与原因说明；
  - 关联任务/Issue（如有）；
  - 涉及 UI 时附截图或录屏；
  - 测试说明（执行了什么、结果如何）。
