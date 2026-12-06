/**
 * Grammar check — browser half.
 *
 * One compact control in `conversation.input.right` plus a panel that renders
 * the corrected draft, the highlighted changes, and the typed issue list.
 * Every composer mutation happens here, only after an explicit click, and only
 * after the draft is proven unchanged since the check that produced it.
 *
 * Loaded through the harness module loader: the factory registers a lazy
 * factory, which registers the slot cell. No JSX, no build step, no CSS file:
 * plain `createElement` and one injected stylesheet built from theme tokens.
 */
window.__ModuleLoader__.load({
  id: '@local/grammar-check',
  factory(require) {
    'use strict'

    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    let createPortal
    try {
      // react-dom is a platform module: the composer itself portals through it.
      createPortal = require('react-dom').createPortal
    } catch {
      createPortal = undefined
    }

    const NS = 'grammarCheck'
    const ROUTE = '/_dsh/grammar-check'
    /** Mirrors the host's maxChars; the composer blocks earlier than the server can refuse. */
    const MAX_CHARS = 4000
    /** The server budget is 20 s; the client waits a little longer so the server's TIMEOUT wins. */
    const CLIENT_TIMEOUT_MS = 23000
    /** How long a write into the composer may take to become observable. */
    const SETTLE_TIMEOUT_MS = 2500
    const MAX_DIFF_TOKENS = 600

    const DICT = {
      zh: {
        button: '检查语法',
        buttonHint: '检查草稿中的英文语法（Ctrl+Shift+G）',
        checking: '检查中…',
        panelTitle: '语法检查',
        issueCount: '{count} 个问题',
        clean: '未发现明显问题',
        cleanHint: '未发现需要修改的语法问题。',
        correctedTitle: '修正后的草稿',
        originalTitle: '原文改动',
        issuesTitle: '问题清单',
        occurrence: '第 {n} 处',
        close: '关闭',
        cancel: '取消',
        retry: '重试',
        recheck: '重新检查',
        applyOnly: '仅修改',
        applyAndSend: '修改并发送',
        applying: '正在写入…',
        sending: '正在发送…',
        stale: '文本已变化——请重新检查',
        detailsUnavailable: '模型未给出可用的问题清单，仍可应用修正。',
        errorTitle: '检查失败',
        credentialHint: '请先在「设置 → 模型」中配置模型凭据。',
        reasonEmpty: '先输入要检查的文本',
        reasonNotEnglish: '需要英文文本',
        reasonTooLong: '过长（最多 4000 字符）',
        reasonBusy: '发送中…',
        reasonChecking: '检查中…',
        errNETWORK: '网络错误：无法访问应用服务，请确认页面连接正常后重试。',
        errTIMEOUT: '检查超时，请重试。',
        errMODEL_NO_CREDENTIAL: '尚未配置模型，请先配置模型后重试。',
        errMODEL_RATE_LIMIT: '模型请求被限流，请稍后重试。',
        errMODEL_CONTEXT: '文本超出模型上下文，请缩短后重试。',
        errBAD_JSON: '模型返回的内容无法解析，请重试。',
        errVALIDATION_FAILED: '模型返回的内容不完整，请重试。',
        errHOST_ERROR: '服务端处理失败，请重试。',
        errWRITE_FAILED: '未能写入输入框，草稿保持不变。',
        errSEND_NOT_SETTLED: '输入框未就绪，未发送任何内容。',
        errSEND_FAILED: '修正已写入，但发送失败；草稿未丢失。',
        errSTALE: '文本已变化——请重新检查。',
        errEMPTY: '没有可检查的文本。',
        errNOT_ENGLISH: '这段文本没有英文内容。',
        errTOO_LONG: '文本超过 4000 字符，请缩短后重试。',
        errUNKNOWN_FIELD: '请求包含未知字段。',
        errBAD_ORIGIN: '跨站请求被拒绝。',
        errBODY_TOO_LARGE: '请求体过大。',
        errFALLBACK: '检查失败，请重试。',
      },
      en: {
        button: 'Check grammar',
        buttonHint: 'Check English grammar in the draft (Ctrl+Shift+G)',
        checking: 'Checking…',
        panelTitle: 'Grammar check',
        issueCount: '{count} issue(s)',
        clean: 'No obvious issues',
        cleanHint: 'No grammar problems worth changing were found.',
        correctedTitle: 'Corrected draft',
        originalTitle: 'Changes in the original',
        issuesTitle: 'Issues',
        occurrence: 'occurrence {n}',
        close: 'Close',
        cancel: 'Cancel',
        retry: 'Retry',
        recheck: 'Check again',
        applyOnly: 'Apply only',
        applyAndSend: 'Apply & send',
        applying: 'Applying…',
        sending: 'Sending…',
        stale: 'The text changed — check again',
        detailsUnavailable: 'The model returned no usable issue list; the correction can still be applied.',
        errorTitle: 'The check failed',
        credentialHint: 'Configure a model in Settings → Model first.',
        reasonEmpty: 'Type some text first',
        reasonNotEnglish: 'Needs English text',
        reasonTooLong: 'Too long (max 4000 characters)',
        reasonBusy: 'Sending…',
        reasonChecking: 'Checking…',
        errNETWORK: 'Network error: the app server is unreachable. Check the page connection and retry.',
        errTIMEOUT: 'The check timed out. Please retry.',
        errMODEL_NO_CREDENTIAL: 'No model is configured. Configure one and retry.',
        errMODEL_RATE_LIMIT: 'The model is rate-limited. Try again shortly.',
        errMODEL_CONTEXT: 'The text is too long for the model context. Shorten it and retry.',
        errBAD_JSON: 'The model answer could not be parsed. Please retry.',
        errVALIDATION_FAILED: 'The model answer was incomplete. Please retry.',
        errHOST_ERROR: 'The host failed to process the check. Please retry.',
        errWRITE_FAILED: 'Could not write into the composer; the draft is unchanged.',
        errSEND_NOT_SETTLED: 'The composer never became ready, so nothing was sent.',
        errSEND_FAILED: 'The correction was applied but sending failed; the draft is kept.',
        errSTALE: 'The text changed — check again.',
        errEMPTY: 'There is no text to check.',
        errNOT_ENGLISH: 'The text contains no English.',
        errTOO_LONG: 'The text is longer than 4000 characters.',
        errUNKNOWN_FIELD: 'The request carried an unknown field.',
        errBAD_ORIGIN: 'Cross-origin requests are refused.',
        errBODY_TOO_LARGE: 'The request body is too large.',
        errFALLBACK: 'The check failed. Please retry.',
      },
    }

    const CSS = [
      '.gc-control{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 8px;border:0;border-radius:var(--dsw-radius-md,8px);background:transparent;color:var(--dsw-alias-label-secondary);font-family:var(--dsw-font-family,inherit);font-size:12px;line-height:1;white-space:nowrap;cursor:pointer}',
      '.gc-control:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
      '.gc-control:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}',
      '.gc-control:disabled{color:var(--dsw-alias-label-caption);cursor:not-allowed;opacity:.55}',
      '.gc-control-text{overflow:hidden;text-overflow:ellipsis;max-width:9em}',
      '.gc-spin{display:inline-block;width:12px;height:12px;border:2px solid currentColor;border-top-color:transparent;border-radius:50%;animation:gc-spin .8s linear infinite}',
      '@keyframes gc-spin{to{transform:rotate(360deg)}}',
      '.gc-panel{position:fixed;z-index:2147483000;display:flex;flex-direction:column;box-sizing:border-box;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-panel,12px);box-shadow:var(--dsw-elevation-soft);font-family:var(--dsw-font-family,inherit);font-size:13px;line-height:1.5;overflow:hidden}',
      '.gc-panel:focus{outline:none}',
      '.gc-head{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:.5px solid var(--dsw-alias-border-l2);flex:none}',
      '.gc-title{font-weight:600;font-size:13px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.gc-summary{color:var(--dsw-alias-label-tertiary);font-size:12px;flex:none}',
      '.gc-iconbtn{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border:0;border-radius:var(--dsw-radius-md,8px);background:transparent;color:var(--dsw-alias-label-secondary);font-size:16px;line-height:1;cursor:pointer}',
      '.gc-iconbtn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
      '.gc-iconbtn:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}',
      '.gc-body{padding:10px 12px;overflow-y:auto;flex:1 1 auto;min-height:0;display:flex;flex-direction:column;gap:8px}',
      '.gc-section{font-size:11px;font-weight:600;letter-spacing:.02em;color:var(--dsw-alias-label-tertiary)}',
      '.gc-text{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font-family:inherit;font-size:13px}',
      '.gc-text-secondary{color:var(--dsw-alias-label-secondary);font-size:12px}',
      '.gc-del{background:var(--dsw-alias-state-error-tertiary,rgba(240,80,80,.14));color:var(--dsw-alias-state-error-primary,#c0392b);text-decoration:line-through;border-radius:3px}',
      '.gc-add{background:var(--dsw-alias-state-business-tertiary,rgba(60,140,240,.16));color:var(--dsw-alias-state-business-primary);border-radius:3px}',
      '.gc-issues{display:flex;flex-direction:column;gap:6px}',
      '.gc-issue{display:flex;gap:6px;align-items:flex-start;font-size:12px}',
      '.gc-type{flex:none;padding:0 6px;height:18px;line-height:18px;border-radius:9px;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-secondary);font-size:11px}',
      '.gc-words{min-width:0;overflow-wrap:anywhere}',
      '.gc-arrow{color:var(--dsw-alias-label-caption);margin:0 4px}',
      '.gc-muted{color:var(--dsw-alias-label-secondary);font-size:12px}',
      '.gc-banner{padding:6px 8px;border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-state-error-tertiary,rgba(240,80,80,.12));color:var(--dsw-alias-state-error-primary,#b03030);font-size:12px}',
      '.gc-foot{display:flex;gap:8px;justify-content:flex-end;padding:10px 12px;border-top:.5px solid var(--dsw-alias-border-l2);flex:none;flex-wrap:wrap}',
      '.gc-btn{height:28px;padding:0 12px;border-radius:var(--dsw-radius-md,8px);border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-family:inherit;font-size:12px;cursor:pointer}',
      '.gc-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}',
      '.gc-btn:disabled{opacity:.5;cursor:not-allowed}',
      '.gc-btn:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}',
      '.gc-btn-primary{border-color:transparent;background:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-label-primary-inverted,#fff)}',
      '.gc-btn-primary:hover:not(:disabled){filter:brightness(1.06)}',
      '.gc-clamp{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}',
      '.gc-checking{display:flex;align-items:center;gap:8px;color:var(--dsw-alias-label-secondary);font-size:12px}',
    ].join('')

    /** The bundled copy of the translation table, used when the locale service does not seat `t`. */
    function fallbackTranslate() {
      let language = 'zh'
      try {
        const lang = document.documentElement.lang
        if (typeof lang === 'string' && lang.toLowerCase().indexOf('en') === 0) language = 'en'
      } catch {
        // No document: keep the product default.
      }
      const dict = DICT[language] || DICT.zh
      return (key, params) => {
        const template = dict[key] !== undefined ? dict[key] : (DICT.zh[key] !== undefined ? DICT.zh[key] : key)
        if (params === undefined) return template
        return template.replace(/\{(\w+)\}/g, (match, name) => (
          name in params ? String(params[name]) : match
        ))
      }
    }

    /** Which language the model should write explanations in. */
    function explanationLocale() {
      try {
        const lang = document.documentElement.lang
        if (typeof lang === 'string' && lang.toLowerCase().indexOf('en') === 0) return 'en'
      } catch {
        // Fall through to the product default.
      }
      return 'zh'
    }

    /** One injected stylesheet; claimed by the plugin during materialization so HMR can unload it. */
    function ensureStyles() {
      if (typeof document === 'undefined' || document.head === null) return
      if (document.getElementById('grammar-check-styles') !== null) return
      const style = document.createElement('style')
      style.id = 'grammar-check-styles'
      style.textContent = CSS
      document.head.appendChild(style)
    }

    /**
     * Split text into diffable tokens: words, numbers, whitespace runs, single
     * other characters. CJK falls into single characters, so mixed drafts still
     * diff correctly without a language-specific tokenizer.
     */
    function tokenize(text) {
      if (typeof text !== 'string' || text === '') return []
      return text.match(/[A-Za-z]+(?:['’][A-Za-z]+)?|\d+(?:[.,]\d+)*|\s+|[^\sA-Za-z\d]/g) || []
    }

    /**
     * Word-level diff over the original and corrected drafts.
     * @returns `{ before, after }` segment lists, or `undefined` when the drafts are too large to diff cheaply.
     */
    function diffSegments(original, corrected) {
      const before = tokenize(original)
      const after = tokenize(corrected)
      if (before.length === 0 && after.length === 0) return { before: [], after: [] }
      if (before.length > MAX_DIFF_TOKENS || after.length > MAX_DIFF_TOKENS) return undefined
      const rows = before.length
      const cols = after.length
      const width = cols + 1
      const table = new Uint32Array((rows + 1) * width)
      for (let i = rows - 1; i >= 0; i -= 1) {
        for (let j = cols - 1; j >= 0; j -= 1) {
          table[i * width + j] = before[i] === after[j]
            ? table[(i + 1) * width + j + 1] + 1
            : Math.max(table[(i + 1) * width + j], table[i * width + j + 1])
        }
      }
      const beforeSegments = []
      const afterSegments = []
      const push = (list, kind, token) => {
        const last = list[list.length - 1]
        if (last !== undefined && last.kind === kind) last.text += token
        else list.push({ kind, text: token, key: list.length })
      }
      let i = 0
      let j = 0
      while (i < rows && j < cols) {
        if (before[i] === after[j]) {
          push(beforeSegments, 'same', before[i])
          push(afterSegments, 'same', before[i])
          i += 1
          j += 1
        } else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) {
          push(beforeSegments, 'del', before[i])
          i += 1
        } else {
          push(afterSegments, 'ins', after[j])
          j += 1
        }
      }
      while (i < rows) {
        push(beforeSegments, 'del', before[i])
        i += 1
      }
      while (j < cols) {
        push(afterSegments, 'ins', after[j])
        j += 1
      }
      return { before: beforeSegments, after: afterSegments }
    }

    /** Highlighted run of text: `same` stays plain, `del`/`ins` become semantic elements. */
    function renderDiff(segments) {
      return segments.map((segment) => {
        if (segment.kind === 'same') return segment.text
        return h(
          segment.kind === 'del' ? 'del' : 'ins',
          { key: segment.key, className: segment.kind === 'del' ? 'gc-del' : 'gc-add' },
          segment.text,
        )
      })
    }

    /** Reason key for a disabled control, or `null` when the control is enabled. */
    function disableReason(t, draft, phase) {
      if (phase !== 'plain') return t('reasonBusy')
      if (typeof draft !== 'string' || draft.trim() === '') return t('reasonEmpty')
      if (!/[A-Za-z]/.test(draft)) return t('reasonNotEnglish')
      if (draft.length > MAX_CHARS) return t('reasonTooLong')
      return null
    }

    /** Human explanation for a host failure code, without ever printing an unknown code to the user. */
    function errorText(t, code) {
      const key = 'err' + String(code || 'HOST_ERROR').replace(/[^A-Z0-9_]/gi, '')
      const text = t(key)
      return text === key ? t('errFALLBACK') : text
    }

    /**
     * Give the caret back to the composer.
     *
     * The published `InputActions` type names a `focus` verb that the shipped
     * facade does not implement, so it is called only when present; otherwise the
     * composer element itself is focused and the caret parked at the end.
     */
    function focusComposer(inputActions) {
      try {
        if (typeof inputActions?.focus === 'function') {
          inputActions.focus()
          return
        }
      } catch {
        // Fall through to the element fallback.
      }
      try {
        const editor = document.querySelector('[contenteditable="true"], textarea')
        if (editor === null) return
        editor.focus()
        if (typeof editor.setSelectionRange === 'function') {
          const end = editor.value.length
          editor.setSelectionRange(end, end)
          return
        }
        const range = document.createRange()
        range.selectNodeContents(editor)
        range.collapse(false)
        const selection = window.getSelection()
        if (selection === null) return
        selection.removeAllRanges()
        selection.addRange(range)
      } catch {
        // Focus is best effort: the draft is already correct.
      }
    }

    const CheckIcon = () => h(
      'svg',
      { width: 14, height: 14, viewBox: '0 0 16 16', 'aria-hidden': 'true', focusable: 'false' },
      h('path', {
        d: 'M2.2 8.7 5.5 12 13.8 3.5',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.7,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }),
    )

    const Spinner = () => h('span', { className: 'gc-spin', 'aria-hidden': 'true' })

    /** The slot cell: one control plus its panel. */
    function GrammarCheckControl(props) {
      const { useInput, inputActions, sessionId } = props
      const t = typeof props.t === 'function' ? props.t : fallbackTranslate()

      const draft = useInput((state) => state.draft)
      const phase = useInput((state) => state.phase)
      const draftRev = useInput((state) => state.draftRev)

      /** idle | checking | result | error | applying | sending */
      const [status, setStatus] = useState('idle')
      const [open, setOpen] = useState(false)
      const [result, setResult] = useState(null)
      const [failure, setFailure] = useState(null)
      const [anchor, setAnchor] = useState(null)

      const buttonRef = useRef(null)
      const panelRef = useRef(null)
      const abortRef = useRef(null)
      /** What the displayed result was computed from; the staleness gate compares against it. */
      const checkRef = useRef(null)
      /** Live composer snapshot of the current render, read by the post-write polls. */
      const latestRef = useRef({ draft, phase, draftRev })
      const mountedRef = useRef(true)
      const operationRef = useRef(0)
      const applyingRef = useRef(false)
      const sessionRef = useRef(sessionId)

      latestRef.current = { draft, phase, draftRev }

      const text = typeof draft === 'string' ? draft : ''
      const disabledReason = disableReason(t, text, phase)
      const busy = status === 'applying' || status === 'sending'
      const checking = status === 'checking'

      const stale = status === 'result' && result !== null && (
        checkRef.current === null
        || checkRef.current.sessionId !== sessionId
        || checkRef.current.text !== text
        || checkRef.current.rev !== draftRev
      )

      const measure = useCallback(() => {
        const element = buttonRef.current
        if (element === null) return null
        const rect = element.getBoundingClientRect()
        const viewport = window.innerWidth || 1024
        const width = Math.min(440, Math.max(260, viewport - 24))
        const left = Math.max(12, Math.min(rect.right - width, viewport - width - 12))
        const bottom = Math.max(12, (window.innerHeight || 768) - rect.top + 8)
        const maxHeight = Math.max(180, Math.min(520, rect.top - 28))
        return { left, bottom, width, maxHeight }
      }, [])

      const close = useCallback((refocus) => {
        setOpen(false)
        setStatus('idle')
        setResult(null)
        setFailure(null)
        setAnchor(null)
        checkRef.current = null
        if (refocus) focusComposer(inputActions)
      }, [inputActions])

      /** Poll the live composer snapshot until `predicate` holds; resolves `false` on timeout or unmount. */
      const waitFor = useCallback((predicate) => new Promise((resolve) => {
        const startedAt = performance.now()
        const tick = () => {
          if (!mountedRef.current) {
            resolve(false)
            return
          }
          if (predicate(latestRef.current)) {
            resolve(true)
            return
          }
          if (performance.now() - startedAt > SETTLE_TIMEOUT_MS) {
            resolve(false)
            return
          }
          requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }), [])

      const runCheck = useCallback(async () => {
        if (disabledReason !== null) return
        const snapshotText = text
        const snapshotRev = draftRev
        operationRef.current += 1
        const operation = operationRef.current
        if (abortRef.current !== null) abortRef.current.abort()
        const controller = new AbortController()
        abortRef.current = controller
        const timer = setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS)
        checkRef.current = { text: snapshotText, rev: snapshotRev, sessionId }
        setResult(null)
        setFailure(null)
        setStatus('checking')
        setOpen(true)
        setAnchor(measure())
        try {
          const response = await fetch(ROUTE, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ text: snapshotText, explanationLocale: explanationLocale() }),
            signal: controller.signal,
          })
          const payload = await response.json().catch(() => null)
          if (!mountedRef.current || operationRef.current !== operation) return
          if (!response.ok || payload === null || payload.ok !== true) {
            setFailure({
              code: payload !== null && typeof payload.code === 'string' ? payload.code : 'HOST_ERROR',
              message: payload !== null && typeof payload.message === 'string' ? payload.message : '',
            })
            setStatus('error')
            return
          }
          setResult(payload)
          setStatus('result')
        } catch (error) {
          if (!mountedRef.current || operationRef.current !== operation) return
          setFailure({ code: controller.signal.aborted ? 'TIMEOUT' : 'NETWORK', message: '' })
          setStatus('error')
        } finally {
          clearTimeout(timer)
          if (abortRef.current === controller) abortRef.current = null
        }
      }, [disabledReason, text, draftRev, sessionId, measure])

      /** User-initiated dismissal: refused while a write or a send is in flight. */
      const dismiss = useCallback((refocus) => {
        if (applyingRef.current) return
        close(refocus)
      }, [close])

      const cancel = useCallback(() => {
        operationRef.current += 1
        if (abortRef.current !== null) {
          abortRef.current.abort()
          abortRef.current = null
        }
        close(true)
      }, [close])

      /**
       * Write the corrected draft, verify it landed, and optionally send it.
       * Both paths refuse to continue when the draft moved since the check.
       */
      const applyResult = useCallback(async (andSend) => {
        if (applyingRef.current) return
        if (result === null || status !== 'result') return
        const checked = checkRef.current
        if (checked === null) return
        const expected = result.corrected
        const fresh = checked.sessionId === sessionId
          && latestRef.current.draft === checked.text
          && latestRef.current.draftRev === checked.rev
        if (!fresh) {
          setStatus('error')
          setFailure({ code: 'STALE', message: '' })
          return
        }
        applyingRef.current = true
        setFailure(null)
        setStatus('applying')
        try {
          inputActions.setDraft(expected)
          const written = await waitFor((snapshot) => snapshot.draft === expected)
          if (!written) {
            setStatus('error')
            setFailure({ code: 'WRITE_FAILED', message: '' })
            return
          }
          if (!andSend) {
            close(true)
            return
          }
          if (checkRef.current === null || checkRef.current.sessionId !== sessionId) {
            setStatus('error')
            setFailure({ code: 'STALE', message: '' })
            return
          }
          setStatus('sending')
          const settled = await waitFor((snapshot) => snapshot.draft === expected && snapshot.phase === 'plain')
          if (!settled) {
            setStatus('error')
            setFailure({ code: 'SEND_NOT_SETTLED', message: '' })
            return
          }
          if (!mountedRef.current) return
          // Exactly one submit per explicit click: the linear flow above allows no second call.
          inputActions.submit()
          const sent = await waitFor((snapshot) => snapshot.draft === '')
          if (!sent) {
            setStatus('error')
            setFailure({ code: 'SEND_FAILED', message: '' })
            return
          }
          close(true)
        } finally {
          applyingRef.current = false
        }
      }, [result, status, sessionId, inputActions, waitFor, close])

      // Keep the panel anchored to the control as the window or the composer resizes.
      useEffect(() => {
        if (!open) return undefined
        setAnchor(measure())
        const onResize = () => setAnchor(measure())
        window.addEventListener('resize', onResize)
        return () => window.removeEventListener('resize', onResize)
      }, [open, measure, text.length])

      // Escape closes; capture phase so the composer cannot swallow it first.
      useEffect(() => {
        if (!open) return undefined
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return
          event.stopPropagation()
          dismiss(true)
        }
        window.addEventListener('keydown', onKeyDown, true)
        return () => window.removeEventListener('keydown', onKeyDown, true)
      }, [open, dismiss])

      // A click anywhere outside the panel closes it (and cancels an in-flight check).
      useEffect(() => {
        if (!open) return undefined
        const onPointerDown = (event) => {
          const target = event.target
          if (panelRef.current !== null && panelRef.current.contains(target)) return
          if (buttonRef.current !== null && buttonRef.current.contains(target)) return
          // The composer stays live on purpose: editing the draft is how a result
          // becomes stale, and the panel must be able to say so (§3.6).
          if (target instanceof Element
            && (target.closest('[contenteditable="true"]') !== null || target.tagName === 'TEXTAREA')) return
          if (checking) cancel()
          else dismiss(false)
        }
        window.addEventListener('pointerdown', onPointerDown, true)
        return () => window.removeEventListener('pointerdown', onPointerDown, true)
      }, [open, checking, cancel, dismiss])

      // Ctrl+Shift+G while the draft is checkable.
      useEffect(() => {
        const onKeyDown = (event) => {
          if (!event.ctrlKey || !event.shiftKey || event.altKey || event.metaKey) return
          if (event.key !== 'G' && event.key !== 'g') return
          if (disabledReason !== null) return
          event.preventDefault()
          event.stopPropagation()
          void runCheck()
        }
        window.addEventListener('keydown', onKeyDown, true)
        return () => window.removeEventListener('keydown', onKeyDown, true)
      }, [disabledReason, runCheck])

      // A session switch drops every trace of the previous check.
      useEffect(() => {
        if (sessionRef.current === sessionId) return
        sessionRef.current = sessionId
        operationRef.current += 1
        if (abortRef.current !== null) {
          abortRef.current.abort()
          abortRef.current = null
        }
        checkRef.current = null
        setOpen(false)
        setResult(null)
        setFailure(null)
        setStatus('idle')
        setAnchor(null)
      }, [sessionId])

      // Unmount aborts in-flight work; a late answer can never touch a dead composer.
      useEffect(() => () => {
        mountedRef.current = false
        if (abortRef.current !== null) {
          abortRef.current.abort()
          abortRef.current = null
        }
      }, [])

      // Announce results to assistive tech without stealing focus from a typing user.
      useEffect(() => {
        if (status !== 'result' && status !== 'error') return
        if (typeof document === 'undefined') return
        const active = document.activeElement
        const typing = active !== null && active !== undefined && (
          active.tagName === 'INPUT'
          || active.tagName === 'TEXTAREA'
          || active.isContentEditable === true
        )
        if (!typing && panelRef.current !== null) panelRef.current.focus()
      }, [status])

      const buttonLabel = checking ? t('checking') : t('button')
      const buttonTitle = disabledReason !== null ? disabledReason
        : busy ? t('reasonBusy')
          : t('buttonHint')

      const control = h(
        'button',
        {
          ref: buttonRef,
          type: 'button',
          className: 'gc-control',
          title: buttonTitle,
          'aria-label': disabledReason !== null ? `${buttonLabel} — ${disabledReason}` : buttonLabel,
          'aria-expanded': open,
          'aria-haspopup': 'dialog',
          disabled: disabledReason !== null || busy || checking,
          onClick: () => {
            if (busy) return
            if (status === 'result' || status === 'error') close(false)
            else void runCheck()
          },
        },
        checking ? h(Spinner) : h(CheckIcon),
        h('span', { className: 'gc-control-text' }, buttonLabel),
      )

      if (!open || anchor === null) return control

      const panelStyle = {
        left: `${anchor.left}px`,
        bottom: `${anchor.bottom}px`,
        width: `${anchor.width}px`,
        maxHeight: `${anchor.maxHeight}px`,
      }

      const segments = result !== null && typeof result.corrected === 'string'
        ? diffSegments(typeof result.draftText === 'string' ? result.draftText : text, result.corrected)
        : undefined
      const originalText = checkRef.current !== null ? checkRef.current.text : text

      const body = []
      if (checking) {
        body.push(h(
          'div',
          { key: 'checking', className: 'gc-checking', role: 'status' },
          h(Spinner),
          h('span', null, t('checking')),
        ))
      } else if (status === 'error') {
        const code = failure !== null ? failure.code : 'HOST_ERROR'
        body.push(h(
          'div',
          { key: 'error', className: 'gc-banner', role: 'alert' },
          h('div', null, errorText(t, code)),
          code === 'MODEL_NO_CREDENTIAL' ? h('div', { className: 'gc-muted' }, t('credentialHint')) : null,
          failure !== null && failure.message !== '' && code !== 'MODEL_NO_CREDENTIAL'
            ? h('div', { className: 'gc-muted gc-clamp' }, String(failure.message).slice(0, 240))
            : null,
        ))
      } else if (result !== null) {
        if (stale) {
          body.push(h('div', { key: 'stale', className: 'gc-banner', role: 'alert' }, t('stale')))
        }
        if (result.hasIssues === true) {
          body.push(h(
            'div',
            { key: 'corrected', className: 'gc-text' },
            segments !== undefined ? renderDiff(segments.after) : result.corrected,
          ))
          body.push(h('div', { key: 'orig-label', className: 'gc-section' }, t('originalTitle')))
          body.push(h(
            'div',
            { key: 'original', className: 'gc-text gc-text-secondary' },
            segments !== undefined ? renderDiff(segments.before) : originalText,
          ))
          if (Array.isArray(result.issues) && result.issues.length > 0) {
            body.push(h('div', { key: 'issues-label', className: 'gc-section' }, t('issuesTitle')))
            body.push(h(
              'div',
              { key: 'issues', className: 'gc-issues' },
              result.issues.slice(0, 50).map((issue, index) => h(
                'div',
                { key: `issue-${index}`, className: 'gc-issue' },
                h('span', { className: 'gc-type' }, issue.type),
                h(
                  'div',
                  { className: 'gc-words' },
                  h('span', null, issue.original === '' ? '—' : issue.original),
                  h('span', { className: 'gc-arrow' }, '→'),
                  h('strong', null, issue.replacement === '' ? '—' : issue.replacement),
                  issue.occurrence !== undefined ? h('span', { className: 'gc-muted' }, ` · ${t('occurrence', { n: issue.occurrence })}`) : null,
                  issue.explanation !== '' ? h('div', { className: 'gc-muted' }, issue.explanation) : null,
                ),
              )),
            ))
          }
          if (result.details === false) {
            body.push(h('div', { key: 'details', className: 'gc-muted' }, t('detailsUnavailable')))
          }
        } else {
          body.push(h('div', { key: 'clean', className: 'gc-section' }, t('clean')))
          body.push(h('div', { key: 'clean-hint', className: 'gc-text gc-text-secondary' }, t('cleanHint')))
        }
      }

      const footer = []
      if (checking) {
        footer.push(h(
          'button',
          { key: 'cancel', type: 'button', className: 'gc-btn', onClick: () => cancel() },
          t('cancel'),
        ))
      } else if (status === 'error') {
        footer.push(h(
          'button',
          { key: 'close', type: 'button', className: 'gc-btn', onClick: () => dismiss(true) },
          t('close'),
        ))
        footer.push(h(
          'button',
          {
            key: 'retry',
            type: 'button',
            className: 'gc-btn gc-btn-primary',
            onClick: () => { void runCheck() },
          },
          t('retry'),
        ))
      } else if (result !== null) {
        if (stale) {
          footer.push(h(
            'button',
            { key: 'close', type: 'button', className: 'gc-btn', disabled: busy, onClick: () => dismiss(true) },
            t('close'),
          ))
          footer.push(h(
            'button',
            {
              key: 'recheck',
              type: 'button',
              className: 'gc-btn gc-btn-primary',
              disabled: disabledReason !== null,
              onClick: () => { void runCheck() },
            },
            t('recheck'),
          ))
        } else if (result.hasIssues !== true) {
          footer.push(h(
            'button',
            { key: 'close', type: 'button', className: 'gc-btn gc-btn-primary', disabled: busy, onClick: () => dismiss(true) },
            t('close'),
          ))
        } else {
          footer.push(h(
            'button',
            {
              key: 'close',
              type: 'button',
              className: 'gc-btn',
              disabled: busy,
              onClick: () => dismiss(true),
            },
            t('close'),
          ))
          footer.push(h(
            'button',
            {
              key: 'apply',
              type: 'button',
              className: 'gc-btn',
              disabled: busy,
              onClick: () => { void applyResult(false) },
            },
            status === 'applying' ? t('applying') : t('applyOnly'),
          ))
          footer.push(h(
            'button',
            {
              key: 'send',
              type: 'button',
              className: 'gc-btn gc-btn-primary',
              disabled: busy,
              onClick: () => { void applyResult(true) },
            },
            status === 'sending' ? t('sending') : t('applyAndSend'),
          ))
        }
      }

      const summary = result !== null && result.hasIssues === true
        ? t('issueCount', { count: result.issues.length })
        : null

      const panel = h(
        'div',
        {
          ref: panelRef,
          className: 'gc-panel',
          role: 'dialog',
          'aria-label': t('panelTitle'),
          tabIndex: -1,
          style: panelStyle,
        },
        h(
          'div',
          { className: 'gc-head' },
          h('span', { className: 'gc-title' }, t('panelTitle')),
          summary !== null ? h('span', { className: 'gc-summary' }, summary) : null,
          h(
            'button',
            {
              type: 'button',
              className: 'gc-iconbtn',
              'aria-label': t('close'),
              title: t('close'),
              disabled: busy,
              onClick: () => dismiss(true),
            },
            '×',
          ),
        ),
        h('div', { className: 'gc-body', 'aria-live': 'polite' }, body),
        footer.length > 0 ? h('div', { className: 'gc-foot' }, footer) : null,
      )

      return h(
        React.Fragment,
        null,
        control,
        typeof createPortal === 'function' && typeof document !== 'undefined'
          ? createPortal(panel, document.body)
          : panel,
      )
    }

    ensureStyles()

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(
          () => ctx.locale.register(NS, 'zh', DICT.zh),
          'grammar-check: locale zh',
        )
        ctx.effect(
          () => ctx.locale.register(NS, 'en', DICT.en),
          'grammar-check: locale en',
        )
        ctx.effect(
          () => ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
            name: 'conversation.input.right',
            id: 'grammar-check',
            order: 10,
            locale: NS,
          }, GrammarCheckControl)),
          'grammar-check: control',
        )
      },
    }
  },
})
