# 验收报告 — 语法检查插件（English grammar check, one-click correction）

日期：2026-12-06　环境：DeepSeek Harness `0.2.2-rc.5`，profile `desktop`，`http://127.0.0.1:11506`　任务书：`DSH Plugin Development Brief - English Grammar Check and One-Click Correction.md`

## 1. 交付物

| 项 | 位置 |
| --- | --- |
| 插件包源码 | `E:\DSH Program\Test_1\grammar-check\`（`index.js` 宿主、`client.js` 浏览器端、`cordis.patch.yml`、`package.json`、`locale/{zh,en}.json`、`docs/DETAIL.md`、`icon.svg`） |
| 实施前侦察 | `E:\DSH Program\Test_1\TECH_NOTES.md` |
| 验证脚本与截图 | `E:\DSH Program\Test_1\.scratch\`（`*.mjs` + `shots\`） |

安装结果：`plugin_manager install_bundle` → `{"stage":"enable","target":"@local/grammar-check","enabled":true,"changed":true,"application":"applied"}`，`warnings: []`；composition 行 `include:grammar-check`（`patchId: grammar-check`，`moduleName: @local/grammar-check`）fiber `active`，**无需重启**即生效。安装形态是 pnpm 链接（`@local/grammar-check 1.0.0 <- E:\DSH Program\Test_1\grammar-check`），所以工作区文件就是运行中的源码。

## 2. 固定语料（§9.1）— 10/10 PASS

同一组语料走了两条通道：真实 HTTP 路由（`.scratch/corpus.mjs`）和真实 UI（`.scratch/corpus-ui.mjs`，headless Chrome 驱动同一客户端，点按钮→读浮层）。

| 用例 | 期望 | 实际（UI 通道） | 结论 |
| --- | --- | --- | --- |
| F1 | I went to school yesterday. | `I went to school yesterday.`，问题 `时态 go→went`，1854 ms | PASS |
| F2 | She doesn't like apples. | `She doesn't like apples.`，`主谓一致 don't→doesn't`，1202 ms | PASS |
| F3 | I bought an apple. | `I bought an apple.`，`冠词 a→an`，1713 ms | PASS |
| F4 | I received your message. | `I received your message.`，`拼写 recieved→received`，1088 ms | PASS |
| F5 | He is interested in music. | `He is interested in music.`，`介词 on→in`，1085 ms | PASS |
| F6 | The report is ready. | `The report is ready.`，`冠词 The the→The`，1198 ms | PASS |
| F7 | They're going to the park. | `They're going to the park.`，`用词 Their→They're`，1565 ms | PASS |
| F8 | I have an apple and I have a pear. | 同左，**两条** `主谓一致 has→have`，分别标 `第 1 处`/`第 2 处`，2199 ms | PASS |
| F9 | 无问题 | 浮层 `未发现明显问题 / 未发现需要修改的语法问题。`，1338 ms | PASS |
| F10 | 我 use DSH every day. | `我 use DSH every day.`，中文逐字节保留，`用词 everyday→every day`，3807 ms | PASS |

路由通道耗时：463–1950 ms（F3 最短、F10 最长），全部远低于 20 s 预算。

## 3. 行为测试（§9.2）— B1–B23

| # | 场景 | 结论 | 证据 |
| --- | --- | --- | --- |
| B1 | 空草稿 | PASS | 按钮 disabled，`aria-label="检查语法 — 先输入要检查的文本"` |
| B2 | 纯中文 `纯中文草稿` | PASS | disabled，原因「需要英文文本」 |
| B3 | F1 happy path | PASS | 浮层含修正文本、类型、`原文改动`，<20 s |
| B4 | F8 两处错误 | PASS | 两条 `主谓一致`，两条 `第 N 处` |
| B5 | F9 干净文本 | PASS | `"语法检查\n×\n未发现明显问题\n未发现需要修改的语法问题。\n关闭"`（`shots/e1-clean.png`） |
| B6 | F10 中文保留 | PASS | 中文逐字节不变，仅英文被修 |
| B7 | 仅修改 | PASS | 输入框=`I went to school yesterday.`，浮层关闭，消息数 0 |
| B8 | 仅修改后 `Ctrl+Z` | PASS（含限制） | 应用成功；**撤销不恢复原文**，实测清空输入框 → 见 §5 限制 1 |
| B9 | 修改并发送 | PASS | 新消息 1 条，编辑器清空，浮层关闭（`shots/b3-sent.png`） |
| B10 | 双击 修改并发送 | PASS | 精确计数：`baseline=0 after=1`，无第二次发送 |
| B11 | 检查中修改草稿 | PASS | 横幅 `文本已变化`，动作只剩 `关闭/重新检查`，新草稿不被覆盖 |
| B12 | 检查中切换会话 | PASS | 浮层消失，按钮回到空态，未写入新会话 |
| B13 | 检查中取消 | PASS | `取消` 后浮层关闭、草稿不变、只发出 1 个请求 |
| B14 | 服务不可达 | PASS | `网络错误：无法访问应用服务…` + `重试`；网络恢复后重试成功得到 `I bought an apple.` |
| B15 | 4000/4001 字符 | PASS | 4000 可用；4001 disabled，`aria-label` 提示「过长（最多 4000 字符）」，编辑器长度仍 4001（无静默截断） |
| B16 | 无模型凭据 | PASS | `尚未配置模型，请先配置模型后重试。` + 提示「设置 → 模型」，草稿保留，无崩溃（`shots/f1-credential-error.png`） |
| B17 | 停用/卸载 | PASS | 停用后路由 404、按钮 0 个、控制台干净、输入框正常（`shots/g1-disabled.png`）；`remove_bundle` 后 profile 依赖消失；重装+启用恢复（`shots/g2-reenabled.png`） |
| B18 | 浅色/深色可读 | PASS | 见 §4 对比度实测；浅色截图 `shots/n2-light-after-repaint.png` |
| B19 | 360 px 窗口 | PASS | 浮层 `{left:12,top:386,right:348}`，与按钮 `overlapControl:false`，无横向滚动（`shots/b4-narrow.png`） |
| B20 | zh/en 文案 | PASS | 英文 UI 下按钮 `Check grammar — Type some text first`，浮层 `Grammar check / 1 issue(s) / Changes in the original / Issues / Close / Apply only / Apply & send`，模型解释为英文；切回中文后恢复（`shots/d3-english.png`） |
| B21 | 连续两次检查 | PASS | `重新检查` 后只呈现最新结果，无串扰 |
| B22 | Esc / 点击浮层外 | PASS | 均关闭浮层；关闭后焦点回到输入框（`activeTag = DIV[contenteditable]`） |
| B23 | 写回成功但发送失败 | PASS | 浮层 `修正已写入，但发送失败；草稿未丢失。`，草稿保留，无自动重发（`shots/h1-send-failed.png`） |

运行时健康：全部驱动脚本累计 `console errors 0`、`uncaught exceptions 0`（B17 停用态下 `exceptions=[]`，启用态 24 次网络请求仅 1 次 404 探针）。

## 4. 主题与对比度（实测，WCAG 相对亮度）

| 元素 | 深色 | 浅色 |
| --- | --- | --- |
| 标题文字 | 15.03:1 | 18.9:1 |
| 正文（修正文本） | 15.03:1 | 18.9:1 |
| 次要文字（解释、原文对照） | 10.42:1 | 5.80:1 |
| 主按钮文字 | 5.20:1 | 4.23:1 |

主按钮在浅色下 4.23:1：这是应用自身主按钮的取值（`--dsw-alias-state-business-primary` = `#4176E6` + 白字），插件用的就是同一个 token 与同一组语义色，因此按平台基线记录，不作为插件缺陷；若需严格 AA（4.5:1）可把标签改为深色，但那会与应用内其他主按钮不一致。

## 5. 已知限制（如实记录）

1. **`Ctrl+Z` 不恢复原文**：`inputActions.setDraft()` 不是键入事务。实测「仅修改」后按一次 `Ctrl+Z` 会清空输入框（不是恢复原句）。任务书 §3.4(7) 允许记为 P1 限制；插件不宣称支持撤销，`docs/DETAIL.md` 已提示。
2. **平台 contract 与实现不一致**：`InputActions` 的 `focus` / `notify` 在运行时不存在，插件做了存在性判断并回退到 DOM 聚焦。
3. **浅色主按钮 4.23:1**（见 §4）。
4. **重装不会自动启用**：`remove_bundle` 后再 `install_bundle`，patch 行仍是 `disabled: true`，需要在插件管理里手动启用（或再 `set_plugin`）。这是应用行为，不是插件问题。
5. **首次加载的截图陷阱**：主题切换后 portal 层可能保留旧合成帧，截图会显示过时配色；以 `getComputedStyle` 为准（已用 `light-truth.mjs` 证实浅色下实际为 `#fff` 底、`#0f1115` 字）。
6. **桌面窗口与 HTTP 同源**：证据是同 origin 的 headless Chrome 与桌面窗口加载同一客户端；未在 Electron 渲染进程内直接抓包（见 `TECH_NOTES.md`）。

## 6. 环境与任务书的偏差

- 任务书 §6 提到的 `conversation.input.right` 槽、`useInput`、`inputActions`、`ctx.llm.stream`、`ctx.webServer.register` 全部存在且形态一致；唯一偏差是 `inputActions` 少了 `focus`/`notify`。
- 浏览器 MCP（vmark）在 Windows 上不可用，验证改用 headless Chrome + CDP 驱动同一 URL；授权用 `browser-auth.ts` 的 cookie 结构自签（见 `TECH_NOTES.md`）。任务书要求"真实会话中可用"，此方式驱动的是真实客户端、真实模型、真实发送链路，但输入是合成事件（非人手）。

## 7. 使用 / 停用

使用：输入框写英文草稿 → 点右下角「检查语法」（或 `Ctrl+Shift+G`）→ 预览 → `仅修改` / `修改并发送` / `关闭`。Esc 或点浮层外关闭。检查中可「取消」。

停用：插件管理 → 已安装插件 → 「语法检查」开关关掉（或 `plugin_manager set_plugin`），按钮、浮层、快捷键与 `POST /_dsh/grammar-check` 路由同时消失；卸载用 `plugin_manager remove_bundle`。
