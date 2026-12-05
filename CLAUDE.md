# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目概述

本项目用于编写酒馆助手 (Tavern Helper) 的前端界面或脚本。它们在酒馆 (SillyTavern) 中以 iframe 形式运行（前台/后台），可直接调用酒馆助手提供的接口来增强角色卡 UI、实现 meta 游戏、优化酒馆体验等。

## 常用命令

```bash
pnpm build          # 生产构建
pnpm build:dev      # 开发构建
pnpm watch          # 开发模式 --watch（同时启动热重载 socket 服务推送到酒馆网页）
pnpm lint           # ESLint 检查
pnpm lint:fix       # ESLint 自动修复
pnpm format         # Prettier 格式化
pnpm dump           # 将所有 schema.ts 转换为 schema.json
```

`pnpm watch` 会启动 socket.io 服务（端口 6621），将编译结果实时推送到酒馆网页。配合酒馆助手的「允许监听」开关即可实现热重载，无需手动刷新。

## 项目类型识别

每个 `src/` 或 `示例/` 下的独立文件夹是一个项目，webpack 自动扫描 `src/**/index.{ts,tsx,js,jsx}` 作为入口：

- **前端界面**：文件夹中同时有 `index.ts` 和 `index.html` → 打包出 `dist/.../index.html`
- **脚本**：文件夹中仅有 `index.ts` → 打包出 `dist/.../index.js`

流式楼层界面本质上是调用了 `util/streaming.ts` 中 `mountStreamingMessage` 的脚本。

## 核心架构

### 构建系统 (webpack.config.ts)

- 自动发现所有 `src/**/index.{ts,tsx}` 作为入口（深层文件夹取其最短公共路径）
- 前端界面入口使用 `HtmlWebpackPlugin` + `HtmlInlineScriptWebpackPlugin`，最终输出内联了 JS/CSS 的单 HTML 文件
- 脚本入口仅输出 JS 文件
- 开发模式下 `pnpm watch` 同时启动：socket.io 热重载服务、schema.json 自动生成（监听 `schema.ts`）、tavern_sync 角色卡打包

### 自动导入 (unplugin-auto-import)

以下在代码中**无需 import，直接使用**：
- `vue`: `ref`, `computed`, `watch`, `watchEffect`, `createApp`, `defineComponent`, `h`, `inject` 等
- `pinia`: `defineStore`, `createPinia`, `storeToRefs` 等
- `@vueuse/core`: `useIntervalFn`, `watchIgnorable`, `useDebounceFn` 等全部
- `dedent` (default export), `klona`, `useModal` (from vue-final-modal), `z` (from zod)

### 外部依赖 (CDN 加载，不打包)

以下库通过 webpack externals 映射为 CDN 全局变量，**可直接使用但打包时不包含**：
- `$` (jquery), `_` (lodash), `toastr`, `YAML` (yaml), `Vue`, `VueRouter`, `z` (zod), `showdown`

### 酒馆助手接口 (@types/)

`@types/` 中定义了酒馆助手和酒馆原生提供的所有接口。它们在运行时由酒馆环境提供，**代码中可直接使用，无需导入**。优先使用 `@types/function/` 中的高层接口（如 `getChatMessages`、`getVariables`、`replaceWorldbook`），而不是 `@types/iframe/exported.sillytavern.d.ts` 中的底层接口。

### 路径别名

- `@util/*` → `./util/*`
- `@/*` → `./src/*`

### 特殊导入方式

| 语法 | 效果 |
|------|------|
| `import str from './file?raw'` | 文件内容作为字符串。TS/SCSS 会先经 webpack 打包再导出 |
| `import html from './file.html'` | HTML 最小化后作为字符串 |
| `import md from './file.md'` | Markdown 转 HTML 后作为字符串 |
| `import Comp from './file.vue'` | Vue 组件 |
| `import './index.scss'` | 全局样式（前端界面会自动插入 `<head>`） |

### MVU 变量框架

MVU 是一个独立的酒馆助手脚本，作用于消息楼层变量。核心接口定义在 `@types/iframe/exported.mvu.d.ts`。使用前必须 `await waitGlobalInitialized('Mvu')`。`util/mvu.ts` 提供了 `defineMvuDataStore` 用于基于 pinia 的 MVU 变量双向同步。

### 酒馆变量类型

- `global` — 全局共享
- `character` — 绑定角色卡
- `script` — 绑定脚本（需 `script_id`）
- `chat` — 绑定聊天文件
- `message` — 绑定消息楼层（`message_id: number | 'latest'`）

## 详细规则参考

以下 `.cursor/rules/` 文件包含各领域的完整编写规范：

- `项目基本概念.mdc` — 项目结构、最佳实践、加载/卸载规范
- `前端界面.mdc` — index.html 规范、iframe 适配要求
- `脚本.mdc` — jQuery 操作酒馆 DOM、向酒馆挂载 Vue 组件、样式隔离方案
- `酒馆变量.mdc` — 变量读写方式
- `酒馆助手接口.mdc` — 所有可用接口概览
- `mvu变量框架.mdc` — MVU 事件、变量解析、schema 编写规范
- `mvu角色卡.mdc` — 角色卡文件夹结构、世界书编写规范、zod schema 规则
- `mcp.mdc` — 使用 chrome-devtools 连接酒馆网页进行调试
