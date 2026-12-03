// The parts that every screen shares: the page, the sidebar, the steps of the setup, the composer and the deck panel.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { slide } from './data.mjs'
import { ic } from './icons.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const css = readFileSync(join(here, 'shell.css'), 'utf8')

export function sidebar({ active = '', hover = false } = {}) {
  const chat = (name, id) => `<div class="row chat ${active === id ? 'sel' : ''}"><span>${name}</span></div>`
  return `<aside class="rail">
  <div class="brand"><span class="logo">${ic('lines', 15)}</span><b>DeckAgent</b><span class="tog">${ic('panel', 17)}</span></div>
  <div class="nav">
    <div class="row ${active === 'ds' ? 'sel' : ''} ${hover ? 'hov focus' : ''}">${ic('palette')}<span>Design systems</span></div>
  </div>
  <div class="label">Workspaces</div>
  <div class="row">${ic('folder')}<span>Default workspace</span></div>
  ${chat('Q4 business review', 'q4')}
  ${chat('Recycling basics', 'rec')}
  <div class="row">${ic('folder')}<span>Acme launch</span></div>
  ${chat('Launch keynote', 'launch')}
  ${chat('Partner briefing', 'partner')}
  <div class="grow"></div>
  <div class="row addws">${ic('plus')}<span>Add workspace</span></div>
  <div class="account"><span class="av">${ic('sliders', 15)}</span>Settings${ic('up', 14)}</div>
</aside>`
}

export function page(title, inner, extra = '') {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>${css}</style></head>
<body><div class="canvas"></div><div id="app">${inner}</div>${extra}</body></html>`
}

export const steps = cur => {
  const names = ['Start from', 'Brand rules', 'Review', 'Save']
  return `<div class="steps">${names
    .map((n, i) => `${i ? '<span class="bar"></span>' : ''}<span class="s ${i + 1 === cur ? 'cur' : i + 1 < cur ? 'done' : ''}"><span class="n">${i + 1 < cur ? '✓' : i + 1}</span>${n}</span>`)
    .join('')}</div>`
}

export function composer({ text = '', ph = 'Type your message…', mode = 'Chat', narrow = false, att = '', canSend = false, extra = '' } = {}) {
  return `<div class="composer-wrap"><div class="composer ${narrow ? 'narrow' : ''}">
  ${att}${extra}
  <div class="txt">${text || `<span class="ph">${ph}</span>`}</div>
  <div class="tools"><span class="iconbtn">${ic('plus', 18)}</span><span class="chip">${ic(mode === 'Deck' ? 'deck' : 'msg', 15)}${mode}${ic('down', 13)}</span>
  <span class="sp"></span><span class="muted" style="font-size:13px;display:inline-flex;align-items:center;gap:4px">deepseek-chat ${ic('up', 12)}</span>
  <span class="send ${canSend ? '' : 'off'}">${ic('arrowUp', 15)}</span></div></div></div>`
}

export function deckPanel(key, note = '6/6 slides saved') {
  const kinds = ['cover', 'bullets', 'figures', 'chart', 'twocol', 'close']
  return `<aside class="deck">
  <div class="dh"><b>Deck</b><span class="muted small">${note}</span><span class="present">Present</span></div>
  <div class="viewer">
    <div class="stage">${slide(key, 'cover', 352)}</div>
    <div class="vbar"><span class="muted">${ic('left', 14)}</span><span>Previous</span><b style="font-weight:600">1 / 6</b><span>Next</span><span class="muted">${ic('right', 14)}</span><span class="muted">Back to start <span class="key">R</span></span></div>
    <div class="strip">${kinds.map((k, i) => `<div class="tile ${i === 0 ? 'cur' : ''}">${slide(key, k, 112)}<span class="num">${i + 1}</span></div>`).join('')}</div>
  </div>
</aside>`
}
