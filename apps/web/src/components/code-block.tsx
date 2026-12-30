import { Check, ChevronDown, ChevronUp, Copy } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useToast } from '../contexts/toast-context.tsx'
import { codeBlockText } from '../text.ts'
import { Button } from './ui/button.tsx'

const maxCollapsedLines = 16
const copiedResetMs = 1500

type TokenLine = readonly { readonly content: string; readonly color?: string | undefined }[]

const languageAliases: Readonly<Record<string, string>> = {
  ts: 'typescript',
  typescript: 'typescript',
  tsx: 'tsx',
  js: 'javascript',
  javascript: 'javascript',
  jsx: 'jsx',
  json: 'json',
  bash: 'shellscript',
  sh: 'shellscript',
  shell: 'shellscript',
  zsh: 'shellscript',
  shellscript: 'shellscript',
  powershell: 'powershell',
  ps: 'powershell',
  ps1: 'powershell',
  pwsh: 'powershell',
  python: 'python',
  py: 'python',
  sql: 'sql',
  html: 'html',
  css: 'css',
  yaml: 'yaml',
  yml: 'yaml',
  markdown: 'markdown',
  md: 'markdown',
  diff: 'diff',
  patch: 'diff',
}

function canonicalLanguage(value: string | undefined): string | undefined {
  if (!value) return undefined
  return languageAliases[value.trim().toLowerCase()]
}

async function createHighlighter() {
  const [core, engine, light, dark, ...languages] = await Promise.all([
    import('shiki/core'),
    import('shiki/engine/javascript'),
    import('shiki/themes/github-light.mjs'),
    import('shiki/themes/github-dark.mjs'),
    import('shiki/langs/typescript.mjs'),
    import('shiki/langs/tsx.mjs'),
    import('shiki/langs/javascript.mjs'),
    import('shiki/langs/jsx.mjs'),
    import('shiki/langs/json.mjs'),
    import('shiki/langs/shellscript.mjs'),
    import('shiki/langs/powershell.mjs'),
    import('shiki/langs/python.mjs'),
    import('shiki/langs/sql.mjs'),
    import('shiki/langs/html.mjs'),
    import('shiki/langs/css.mjs'),
    import('shiki/langs/yaml.mjs'),
    import('shiki/langs/markdown.mjs'),
    import('shiki/langs/diff.mjs'),
  ])
  return core.createHighlighterCore({
    themes: [light.default, dark.default],
    langs: languages.flatMap(language => language.default),
    engine: engine.createJavaScriptRegexEngine(),
  })
}

let highlighterPromise: ReturnType<typeof createHighlighter> | undefined

function loadHighlighter(): ReturnType<typeof createHighlighter> {
  highlighterPromise ??= createHighlighter()
  return highlighterPromise
}

function readDark(): boolean {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
}

function useDarkTheme(): boolean {
  const [dark, setDark] = useState(readDark)

  useEffect(() => {
    if (typeof document === 'undefined') return
    const update = () => setDark(readDark())
    update()
    const observer = new MutationObserver(update)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])

  return dark
}

interface HighlightedCode {
  readonly code: string
  readonly lang: string
  readonly dark: boolean
  readonly lines: TokenLine[]
}

/**
 * A fenced code block with a language header, Copy and a collapse toggle above 16 lines. Shiki runs on its
 * JavaScript regex engine in a lazy singleton; the tokens become React spans with no HTML injection.
 */
export function CodeBlock(props: { readonly code: string; readonly language?: string }) {
  const toast = useToast()
  const dark = useDarkTheme()
  const [expanded, setExpanded] = useState(false)
  const [copied, setCopied] = useState(false)
  const [highlighted, setHighlighted] = useState<HighlightedCode | undefined>(undefined)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const code = props.code.replace(/\r\n?/g, '\n').replace(/\n$/, '')
  const label = props.language?.trim().toLowerCase() || 'text'
  const lang = canonicalLanguage(props.language)
  const allLines = code.split('\n')
  const lineCount = allLines.length
  const collapsible = lineCount > maxCollapsedLines
  const visibleCount = collapsible && !expanded ? maxCollapsedLines : lineCount
  const visibleCode = allLines.slice(0, visibleCount).join('\n')
  const tokenLines =
    highlighted && highlighted.code === code && highlighted.lang === lang && highlighted.dark === dark
      ? highlighted.lines
      : undefined

  useEffect(() => {
    if (lang === undefined) return
    let cancelled = false
    void loadHighlighter()
      .then(highlighter => {
        if (cancelled) return
        const result = highlighter.codeToTokens(code, { lang, theme: dark ? 'github-dark' : 'github-light' })
        setHighlighted({ code, lang, dark, lines: result.tokens })
      })
      .catch(() => {
        if (!cancelled) setHighlighted(undefined)
      })
    return () => {
      cancelled = true
    }
  }, [code, lang, dark])

  useEffect(() => {
    return () => {
      if (timerRef.current !== undefined) clearTimeout(timerRef.current)
    }
  }, [])

  const copy = async () => {
    const clipboard = navigator.clipboard
    if (!clipboard) {
      toast.push({ kind: 'error', title: codeBlockText.copyFailed })
      return
    }
    try {
      await clipboard.writeText(code)
      setCopied(true)
      if (timerRef.current !== undefined) clearTimeout(timerRef.current)
      timerRef.current = setTimeout(() => setCopied(false), copiedResetMs)
    } catch {
      toast.push({ kind: 'error', title: codeBlockText.copyFailed })
    }
  }

  return (
    <div
      className="overflow-hidden rounded-sm border border-border"
      data-slot="code-block"
      data-language={label}
      data-collapsed={collapsible && !expanded ? 'true' : 'false'}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-2.5 py-1.5">
        <span className="font-mono text-xs text-muted-foreground">{label}</span>
        <Button variant="ghost" size="compact" type="button" onClick={() => void copy()}>
          {copied ? (
            <Check size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />
          ) : (
            <Copy size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />
          )}
          {copied ? codeBlockText.copied : codeBlockText.copy}
        </Button>
      </div>
      <pre
        className="max-w-full overflow-auto p-2.5 font-mono text-xs leading-normal"
        data-highlighted={tokenLines ? 'true' : 'false'}
      >
        {tokenLines ? (
          <code className="font-mono">
            {tokenLines.slice(0, visibleCount).map((line, lineIndex) => (
              <span key={lineIndex} className="block min-h-[1.5em]">
                {line.length === 0
                  ? ' '
                  : line.map((token, tokenIndex) => (
                      <span key={tokenIndex} style={{ color: token.color }}>
                        {token.content}
                      </span>
                    ))}
              </span>
            ))}
          </code>
        ) : (
          <code>{visibleCode}</code>
        )}
      </pre>
      {collapsible && (
        <div className="flex justify-start border-t border-border px-2 py-1.5">
          <Button
            variant="ghost"
            size="compact"
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? (
              <ChevronUp size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />
            ) : (
              <ChevronDown size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />
            )}
            {expanded ? codeBlockText.collapse : codeBlockText.expand(lineCount)}
          </Button>
        </div>
      )}
    </div>
  )
}
