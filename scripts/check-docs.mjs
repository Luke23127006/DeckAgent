import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const blank = text => text.replace(/[^\n]/g, ' ')

const normalize = text => text.replaceAll('\r\n', '\n')

const maskFences = text => {
  let inFence = false
  return text
    .split('\n')
    .map(line => {
      if (line.startsWith('```')) {
        inFence = !inFence
        return blank(line)
      }
      return inFence ? blank(line) : line
    })
    .join('\n')
}

const maskCode = text => maskFences(text).replace(/`[^`\n]*`/g, match => blank(match))

const lineOf = (text, index) => text.slice(0, index).split('\n').length

export const githubSlug = heading =>
  heading
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '')
    .replaceAll(' ', '-')

export const isDocsTarget = relativePath =>
  relativePath === 'AGENTS.md' ||
  relativePath === 'LESSONS.md' ||
  (relativePath.startsWith('docs/') && relativePath.endsWith('.md'))

const collectAnchors = text => {
  const anchors = new Set()
  const seen = new Map()
  for (const line of maskFences(normalize(text)).split('\n')) {
    const heading = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line)
    if (!heading) continue
    const slug = githubSlug(heading[1])
    const count = seen.get(slug) ?? 0
    seen.set(slug, count + 1)
    anchors.add(count === 0 ? slug : `${slug}-${count}`)
  }
  for (const match of maskCode(normalize(text)).matchAll(/<a id="([^"]+)"/g)) anchors.add(match[1])
  return anchors
}

const linkPattern = /\[[^\]\n]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g

const safeDecode = value => {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

const isExternal = target => /^(https?:|mailto:)/.test(target)

export const checkMarkdown = (relativePath, rawText, io) => {
  const text = normalize(rawText)
  const masked = maskCode(text)
  const errors = []
  const add = (line, rule, message) => errors.push({ line, rule, message })

  const ownAnchors = collectAnchors(text)
  for (const match of masked.matchAll(linkPattern)) {
    const target = match[1]
    if (isExternal(target)) continue
    const line = lineOf(masked, match.index)
    const hashIndex = target.indexOf('#')
    const filePart = safeDecode(hashIndex === -1 ? target : target.slice(0, hashIndex))
    const anchor = hashIndex === -1 ? '' : safeDecode(target.slice(hashIndex + 1)).toLowerCase()
    let targetAnchors = ownAnchors
    let targetName = relativePath
    if (filePart !== '') {
      const resolved = path.posix.join(path.posix.dirname(relativePath), filePart)
      if (!io.exists(resolved)) {
        add(line, 'link-file', `Link target "${filePart}" does not exist.`)
        continue
      }
      if (anchor === '' || !resolved.endsWith('.md')) continue
      targetAnchors = collectAnchors(io.readFile(resolved))
      targetName = filePart
    }
    if (anchor !== '' && !targetAnchors.has(anchor)) {
      add(line, 'link-anchor', `Link anchor "#${anchor}" does not exist in "${targetName}".`)
    }
  }

  return errors.toSorted((a, b) => a.line - b.line)
}

const run = () => {
  const output = execFileSync(
    'git',
    ['-c', 'core.quotePath=false', 'ls-files', '--cached', '--others', '--exclude-standard'],
    {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    },
  )
  const targets = output
    .split('\n')
    .map(entry => entry.trim())
    .filter(entry => entry !== '' && isDocsTarget(entry) && existsSync(entry))
  const io = { exists: existsSync, readFile: file => readFileSync(file, 'utf8') }
  const failures = []
  for (const target of targets) {
    for (const error of checkMarkdown(target, io.readFile(target), io)) failures.push({ path: target, ...error })
  }
  for (const failure of failures) console.log(`${failure.path}:${failure.line} ${failure.rule} ${failure.message}`)
  const fileCount = new Set(failures.map(failure => failure.path)).size
  console.log(`check-docs: ${targets.length} file(s) checked, ${failures.length} error(s) in ${fileCount} file(s)`)
  process.exit(failures.length > 0 ? 1 : 0)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) run()
