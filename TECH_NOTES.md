# TECH_NOTES — 语法检查插件（实施前侦察记录）

版本：DeepSeek Harness `0.2.2-rc.5`（desktop profile，`E:\APP\Deepseek Harness`）。本文件只记录"已验证"与"假设"的区别，不重复任务书内容。

## 已验证（有文件/工具出处）

| 结论 | 证据 |
| --- | --- |
| 宿主路由可用：`ctx.webServer.register({ kind:'exact', path, handler })` 返回 disposer，重复 `(kind,path)` 会抛错 | `@deepseek-ai/dsh-host-webserver` README（`docs/subsystems/web-server.md` 由包内 `src/index.ts` 生成）；`@deepseek-ai/dsh-client-hmr/src/index.ts:181-190` 的实际用法 |
| 命名路由先于 carrier 的方法门，handler 必须自己判 `req.method` | 同上源码注释与实测：`GET /_dsh/grammar-check` → 405（我的代码返回），`GET /_dsh/nope` → carrier 的 405 + `allow: GET, HEAD` |
| `ctx.llm.stream()` 是 `AsyncIterable<StreamChunk>`，终止块必须是 `finish` | `docs/subsystems/llm-streaming.md`（`src/index.ts` 生成）；`@deepseek-ai/dsh-session-title-llm/src/index.ts:252-291` 的一次性调用范式 |
| 默认模型来自 `ctx.agentDefaultModel.currentSelection()` | `@deepseek-ai/dsh-agent-default-model/src/index.ts`（`declare module` 里的 `agentDefaultModel`） |
| Cordis 的 `inject` 只表达"必需依赖"，没有可选注入；未注入的服务在属性访问时抛错 | `@deepseek-ai/cordis/src/registry.ts:19`；`src/reflect.ts:152`（`cannot get property "llm" without inject`，实测 502 响应体里就是这个字符串） |
| 未注入读服务的官方出口是 `ctx.reflect.get(name, strict=true)` | `@deepseek-ai/cordis/src/reflect.ts:240-249` |
| 输入槽 `conversation.input.right` 是 `list`/`session` 作用域，注册需要 `id`，可传 `order`、`locale` | `@deepseek-ai/dsh-client-ui-conversation/src/client/contract/slots.ts:325`；`src/client/apply.ts:203,347,444,467` |
| 槽组件拿到 `useInput`、`inputActions`、`sessionId`、`t` | `docs/subsystems/slots.md:95` + 上述 contract |
| 运行时的 `inputActions` 只实现了 9 个方法，**没有** `focus` / `notify`（与 contract 不一致） | `.../dsh-client-ui-conversation/src/client/input/facade.ts:148-162`；实测 `TypeError: inputActions.focus is not a function` |
| `react` / `react-dom` 由平台种子提供，插件包可 `require('react-dom')` 做 portal | `.../dsh-client-ui-conversation/package.json:82-84`（React 18）+ 其 `lib/client.js` 内 `require('react-dom')` |
| 客户端模块只能 `require('react')` 与已声明模块；ledger 里出现未知 id 会让整页起不来 | `docs/subsystems/client-modules.md`（wire 形态 `{ id, url, rev, inject, immediately }`） |
| 主题只能用 `--dsw-alias-*`，portal 到 `document.body` 仍继承 `<html>` 上的 token | 实测：浅色下 `.gc-panel` 背景 `rgb(255,255,255)`、正文 `rgb(15,17,21)` |
| `--dsw-alias-label-primary-inverted` 是"强调色填充上的文字"语义（浅色=白，深色=深墨） | 反例实测：用白色直写时深色下主按钮仅 2.33:1 |

## 假设 / 未能验证

- **桌面窗口与 HTTP 同源**：`DeepSeek Harness.exe` 打开的就是 `http://127.0.0.1:11506` 这个 Web 客户端（同一 profile、同一侧栏会话），所以 `/_dsh/` 的 same-origin `fetch` 在桌面端同样可用。未在 Electron 渲染进程里直接抓包验证；依据是接管同一 URL 的 headless Chrome 与桌面窗口指向同一份客户端资源。
- **`ctx.clientModules` 的重建时机**：改动 `client.js` 后旧页面不会自动换 bundle，只能靠停用/启用插件换新；未去读 HMR 的重建触发条件。
- **模型侧的 `occurrence` 语义**：任务书允许模型省略，实际十例语料里模型只给出 `original/replacement`，靠草稿内顺序匹配定位，未观察到需要 `occurrence` 的场景。

## 实施中发现的三个真实差异

1. `inputActions.focus()` 不存在 → 改为优先调用（若存在），否则聚焦 composer 的 `[contenteditable]`/`textarea` 并把光标放到末尾。
2. 未注入 `llm` 时属性访问直接抛异常 → 用 `ctx.reflect.get` 读取，宿主缺服务时降级为 503 `MODEL_NO_CREDENTIAL` 而不是整个插件起不来。
3. `setDraft()` 的写入不是键入事务，`Ctrl+Z` 不会恢复原文（实测清空输入框）→ 记录为已知限制，不宣称支持撤销。

## 复用脚本（只用于验证，不属于交付物）

`.scratch/` 下：`enode.ps1`（以 `ELECTRON_RUN_AS_NODE` 跑 Node）、`asar.js`（读 app.asar 内源码）、`auth.mjs`（按 `browser-auth.ts` 自签会话 cookie）、`cdp.mjs`（headless Chrome + CDP 驱动真实 UI）、`corpus.mjs`/`corpus-ui.mjs`、`verify-a/b/c/d*.mjs`、`b5/b8/b16/b17/b23*.mjs`、`contrast.mjs`、`panel-dump.mjs`、`light-truth.mjs`。
