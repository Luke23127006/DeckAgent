import type { Components } from 'react-markdown'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { CodeBlock } from './code-block.tsx'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readText(value: unknown): string {
  if (!isRecord(value)) return ''
  if (typeof value.value === 'string') return value.value
  const children = value.children
  return Array.isArray(children) ? children.map(readText).join('') : ''
}

function readLanguage(value: unknown): string | undefined {
  if (!isRecord(value) || !isRecord(value.properties)) return undefined
  const className = value.properties.className
  const names = Array.isArray(className) ? className : typeof className === 'string' ? className.split(/\s+/) : []
  for (const name of names) {
    if (typeof name === 'string' && name.startsWith('language-')) return name.slice('language-'.length)
  }
  return undefined
}

function fencedCode(node: unknown): { readonly code: string; readonly language?: string } | undefined {
  if (!isRecord(node) || !Array.isArray(node.children)) return undefined
  const codeNode = node.children.find(child => isRecord(child) && child.tagName === 'code')
  if (!isRecord(codeNode)) return undefined
  const code = readText(codeNode)
  const language = readLanguage(codeNode)
  return language === undefined ? { code } : { code, language }
}

function safeHref(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value) return undefined
  try {
    const url = new URL(value)
    if ((url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password) return url.href
  } catch {
    // An incomplete or unsupported reference stays readable text.
  }
  return undefined
}

const components: Components = {
  h1: ({ children }) => <h2>{children}</h2>,
  a: ({ href, children }) => {
    const safe = safeHref(href)
    return safe ? (
      <a href={safe} target="_blank" rel="noreferrer noopener">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    )
  },
  pre: ({ node, children }) => {
    const fenced = fencedCode(node)
    if (fenced)
      return <CodeBlock code={fenced.code} {...(fenced.language === undefined ? {} : { language: fenced.language })} />
    return <pre>{children}</pre>
  },
  code: ({ children }) => <code className="rounded-sm bg-muted px-1 py-0.5 font-mono text-xs">{children}</code>,
  table: ({ children }) => (
    <div className="max-w-full overflow-x-auto">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  blockquote: ({ children }) => (
    <blockquote className="border-l-2 border-border pl-3 text-muted-foreground">{children}</blockquote>
  ),
  img: ({ alt }) => <span>{alt ?? ''}</span>,
}

/** GFM Markdown with safe http(s) links and React-rendered, CSP-safe syntax highlighting. */
export function MessageContent(props: { readonly text: string }) {
  return (
    <div className="message-content">
      <Markdown remarkPlugins={[remarkGfm]} components={components}>
        {props.text}
      </Markdown>
    </div>
  )
}
