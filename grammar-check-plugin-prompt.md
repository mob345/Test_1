# 任务提示词：开发 DSH「英文语法检查 + 一键修正」插件

> 把本文件全文粘贴给 DeepSeek Harness 即可启动任务。

## 一、任务目标

在 DeepSeek Harness（DSH）中开发一个插件，实现以下完整体验：

1. 用户在聊天输入框中输入英文草稿后，可以触发语法检查；
2. 插件指出语法/拼写/用词问题，并给出修正后的完整文本；
3. 用户可一键把草稿改成修正文本，随后在两种操作中选择：
   - **修改并发送**：写回修正文本并立即作为本轮消息发送；
   - **仅修改**：只写回修正文本，不发送，由用户自行决定何时发送。

最终交付一个可安装、可验证的 DSH bundle（Host 半边 + Client 半边），而不是设计文档或伪代码。

## 二、环境与前置动作

- 先加载 `dsh-doc` 技能，按其中 `references/create-plugin.md`、`plugin-development.md`、`plugin-practices.md`、`references/verification.md` 的流程执行；本提示词不替代这些权威文档。
- 用 `cordis_inspect_query`（若该版本提供）确认 Client Slots、Service、Theme 的实际形状，不要凭记忆假设 API。
- 交付形式为 workspace 内的 bundle 目录，通过 `plugin_manager` 的 `install_bundle` 安装；不要手写 profile 的 `package.json` 或 `cordis.patch.yml`，不要在 `$DSH_HOME` 里建包或跑 pnpm。
- 若 `plugin_manager` 不可用或被拒绝，把 bundle 留在 workspace，并明确告知用户用 Plugins > Add plugin 安装该目录。

## 三、已核实的技术事实（本机版本，实现前仍以实际源码/工具查询为准）

- Client 插槽：`conversation.input.right`、`conversation.input.left` 是 composer 工具行内的 session 级列表槽；`conversation.composer.dock` 是 composer 卡片下方的 ambient 区域。固定浮层必须 portal 到 `document.body`，否则会被 docked composer 裁剪。
- session 级插槽组件标准 props 含 `useInput`（`InputState` 快照选择器）与 `inputActions`（`InputActions`）。
- `InputState`：`draft` 为当前草稿文本，`draftRev` 为单调修订号，`phase` 表示是否在提交/发送中。
- `InputActions`：`setDraft(text)` 整体替换草稿；`submit()` 触发发送；`insertText`、`persistDraft` 等可按需使用。
- Host 侧模型调用：`ctx.llm.stream({ provider, model, messages })` 产出 chunk 流，必须以 terminal `finish` 结束；错误码含 `NO_ADAPTER`、`MISSING_CREDENTIAL`、`AUTH`、`RATE_LIMIT`、`CONTEXT_WINDOW_EXCEEDED` 等。
- Host 侧 HTTP：`ctx.webServer.register(route)` 可注册同源 HTTP 路由并返回 disposer，浏览器端可同源 `fetch`；具体 route 字段与鉴权语义需现场确认。
- Client 半边必须是可加载的浏览器产物：`window.__ModuleLoader__.load({ id, factory(require) { ... } })`，无 JSX、无构建步骤，只能 `require('react')` 等运行时模块。

## 四、功能需求

### 4.1 触发

- 在输入框工具行提供「语法检查」按钮；当草稿不含英文字母、为空或在提交/发送中时禁用并给出原因（title/tooltip）。
- 支持快捷键 `Ctrl+Shift+G` 触发检查。
- 检查进行中按钮显示 loading 状态，并可取消（中止请求）。
- 可选增强（核心验收通过后再做，可跳过）：配置项 `autoCheck` 默认关闭，开启后在英文草稿停顿约 800ms 时自动检查。

### 4.2 检查与结果

- 将草稿文本（上限 4000 字符，超出提示截断或拒绝）发送给模型，要求返回严格 JSON：
  ```json
  {
    "hasIssues": true,
    "corrected": "修正后的完整文本",
    "issues": [
      { "type": "时态", "original": "go", "replacement": "went", "explanation": "过去时需用 went" }
    ]
  }
  ```
- `type` 取值限定为：拼写、冠词、时态、主谓一致、介词、句法、标点、用词、其他；`explanation` 用中文，不超过 40 字。
- 要求模型只输出 JSON（允许剥离 ```json 代码围栏后解析），低温度；解析失败时回退展示原始响应并提示重试，不得崩溃。
- 结果面板展示：
  - 原文与修正文本的对比，修正处高亮（可用词级 diff，不必引入重依赖）；
  - 问题列表（类型 + 原文 → 修正 + 中文说明）；
  - 无问题时显示「未发现明显语法问题」，只保留关闭按钮；
  - 「还原原文」可选，便于误改恢复。

### 4.3 两个操作（核心验收点）

- **修改并发送**：把修正文本写回草稿并立即发送，必须确认实际发出的消息内容是修正后的文本（注意 `setDraft` 后草稿状态的更新时序，必要时等待 `draft`/`draftRev` 反映新文本再 `submit`，并在会话记录中核对）。发送后面板关闭。
- **仅修改**：写回草稿、关闭面板、焦点回到输入框、光标置于末尾，不发送；用户可用 `Ctrl+Z` 撤销这次修改。
- 两个按钮都要有防重复点击处理，请求/写回期间禁用。

### 4.4 冲突与异常

- 检查期间用户修改了草稿（`draftRev` 变化）：丢弃本次结果并提示「文本已变化，请重新检查」，不得覆盖用户新输入。
- 模型/网络失败、超时（20s）、空文本、超长、非英文：在面板内给出可读错误，保留原草稿，不静默失败。
- 关闭面板、切换会话、插件卸载时清理所有请求、定时器、portal 与监听，控制台无报错。

## 五、技术实现要求

### 5.1 bundle 结构

- 目录与包名建议：`@local/grammar-check`，行 id `grammar-check`。
- `package.json`：`type: "module"`；`exports` 暴露 `.`、`./client`、`./locale/*.json`、`./icon`；`files` 覆盖全部运行时文件；`dsh.bundle.patch` 指向 `cordis.patch.yml`；`dsh.client = { platform: "web", immediately: true, inject: ["@deepseek-ai/dsh-client-ui-conversation"] }`。
- `cordis.patch.yml` 用 `insert` 挂载 `id: grammar-check`。
- 另需 `locale/en.json`、`locale/zh.json` 的 `meta.title` / `meta.description` / 可选 `meta.detail`，原创 `icon.svg`，以及 `docs/DETAIL.md`。

### 5.2 Host 半边

- `index.js` 导出 `apply(ctx, config)`；用 `ctx.effect` 注册并返回清理函数。
- 通过 `ctx.llm.stream` 调用模型；模型选择优先取当前会话模型，取不到时使用插件 config 的 `provider`/`model`；两者都没有时返回明确的「请先配置模型」错误，而不是崩溃。
- 提供同源 HTTP 入口（如 `POST /_dsh/grammar-check`）：限制请求体大小、校验 JSON、统一错误响应、支持取消；注册返回的 disposer 交给 `ctx.effect`。
- 若本版本 `ctx.webServer.register` 形态不符或不可用，改用该版本支持的最短替代通道（例如 Host 注册命令、客户端执行），并在交付说明中写明实际通道与验证证据；不要假设 Typert 生成的 API remotes 可直接使用。

### 5.3 Client 半边

- 纯 JS 产物，用 `React.createElement` 或极简 `h()` 辅助，不引入 JSX/TS 编译。
- 按钮注册到 `conversation.input.right`（order 需避免遮挡发送按钮）；结果面板 portal 到 `document.body`，或放入 `conversation.composer.dock`，两种方案择一并在实现说明中解释。
- 状态机清晰：`idle → checking → result → (applying) → closed`；`error` 作为独立分支。
- 颜色只用主题 token（`--dsw-alias-*`），不硬编码；文案全部走 locale。
- `factory` 无副作用；样式、监听、portal 在 `apply`/组件生命周期内用 `ctx.effect` 注册清理。
- 参考骨架（以实际 API 为准）：
  ```js
  window.__ModuleLoader__.load({
    id: '@local/grammar-check',
    factory(require) {
      const React = require('react')
      return {
        inject: ['slots'],
        apply(ctx) {
          ctx.slots.inject('conversation.input.right', () =>
            ctx.slots.register(
              { name: 'conversation.input.right', id: 'grammar-check', order: 0 },
              GrammarCheckButton,
            ),
          )
        },
      }
    },
  })
  ```

### 5.4 安全与隐私

- 只发送用户显式触发检查的草稿文本；不后台扫描会话历史。
- `docs/DETAIL.md` 写明：文本会发送给模型提供方、请求体上限、超时、失败行为、快捷键与配置项。
- 不在日志中打印完整草稿或模型密钥。

## 六、实施步骤（按序执行）

1. 加载 `dsh-doc`，读插件开发/实践/验证文档，确认本机版本事实。
2. 搭最小 bundle：按钮出现 → 能读 `draft` → 能 `setDraft` 写回（先不通模型）。
3. 打通 Host 检查能力：先用浏览器同源 `fetch` 或 curl 直接验证路由与模型调用，再接入 UI。
4. 实现结果面板、两按钮与所有异常分支；重点验证「修改并发送」的时序与最终发送内容。
5. 用 `install_bundle` 安装，刷新页面，按 `references/verification.md` 做 UX 复核（含深浅主题、窄窗口、中英文）。
6. 修复问题后重装或重启，输出最终验证报告。

## 七、验收标准

- [ ] 输入含语法错误的英文，点击检查，20 秒内展示修正文本与问题列表。
- [ ] 点「仅修改」：草稿变为修正文本，未发送，焦点与光标正确，`Ctrl+Z` 可撤销。
- [ ] 点「修改并发送」：会话记录中的消息内容确为修正文本，面板关闭，无重复发送。
- [ ] 检查过程中修改草稿：结果被丢弃并给出提示。
- [ ] 空输入、纯中文、超长文本、断网/无凭据：按钮态或错误提示合理，无崩溃、无静默。
- [ ] 连续两次检查不串结果；关闭面板无残留浮层；切换会话后状态干净。
- [ ] 深色/浅色主题可读，中英文文案完整，按钮在窄窗口下不挤压发送按钮。
- [ ] 禁用/卸载插件后按钮与路由消失，控制台无报错。

## 八、交付物

1. bundle 源码目录：`package.json`、`cordis.patch.yml`、`index.js`、`client.js`、`locale/*.json`、`icon.svg`、`docs/DETAIL.md`。
2. 安装结果（`applied` 状态与 warnings 摘要）。
3. 验证报告：实际测试场景、证据（会话记录片段/截图）、未验证项与已知限制。

## 九、禁止事项

- 不要修改 profile 的 `package.json` / `cordis.patch.yml`，不要在 `$DSH_HOME` 建包。
- 不要 `require` Harness client 内部 primitives，不要 iframe 套 UI，不要往 `document.body` 追加大块应用，不要替换 app root。
- 不要直接发布 JSX/TS 源码当作 client 产物。
- 不要硬编码颜色或把中文/英文文案写死在组件里。
- 不要伪造验证结果；无法验证的部分必须如实标注。

## 十、需求边界

- 只做英文语法/拼写/用词的检查与修正，不承担翻译、改写风格、扩写等任务。
- 不自动改写用户正在输入的内容；所有写回都必须由用户点击触发。
- 不检查会话历史消息，只处理当前草稿。
