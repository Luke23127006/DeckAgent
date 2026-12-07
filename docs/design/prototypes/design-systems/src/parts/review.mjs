// The proposal of a design system (theme values, rules, brand files, sample slide), used by screens E, F and G.
import { acmeLogo, slide } from '../data.mjs'
import { ic } from '../icons.mjs'

export const found = (role, sw, val, src) =>
  `<div style="display:grid;grid-template-columns:130px 20px 1fr;align-items:center;gap:8px;height:30px;font-size:13px"><span class="mono">${role}</span>${sw ? `<span class="sw" style="background:${sw}"></span>` : '<span></span>'}<span>${val} <span class="muted small">· ${src}</span></span></div>`

// F / G. Review the proposal
const roles = [
  ['color.background', '#FFFFFF', 'kept', 'DeckAgent Neutral'],
  ['color.surface', '#FFF4EC', 'file', 'acme-brand-guide.pdf, p. 6'],
  ['color.text', '#1E1B18', 'rules', 'your rules'],
  ['color.muted', '#6B625C', 'file', 'acme-brand-guide.pdf, p. 6'],
  ['color.accent', '#F26B1D', 'rules', 'your rules'],
  ['color.onAccent', '#FFFFFF', 'kept', 'DeckAgent Neutral'],
  ['color.border', '#EADFD6', 'file', 'acme-brand-guide.pdf, p. 6'],
  ['font.heading', 'Bahnschrift SemiBold', 'rules', 'your rules · font file'],
  ['font.body', 'Segoe UI', 'rules', 'your rules'],
  ['type.display', '54 px', 'kept', 'DeckAgent Neutral'],
  ['type.heading', '32 px', 'kept', 'DeckAgent Neutral'],
  ['type.body', '20 px', 'kept', 'DeckAgent Neutral'],
  ['type.caption', '14 px', 'kept', 'DeckAgent Neutral'],
  ['space.unit', '8 px', 'kept', 'DeckAgent Neutral'],
  ['type.lineHeight', '1.35', 'file', 'acme-brand-guide.pdf, p. 9'],
]

function roleTable(conflict) {
  return `<div class="panel" style="padding:4px 14px">
  <div style="display:grid;grid-template-columns:140px 150px 1fr;gap:10px;height:28px;align-items:center;font-size:12px;color:var(--mut);border-bottom:1px solid var(--line)"><span>Role</span><span>Value</span><span>From</span></div>
  ${roles
    .map(([r, v, k, src]) => {
      const isColor = v.startsWith('#')
      if (conflict && r === 'color.accent')
        return `<div style="display:grid;grid-template-columns:140px 150px 1fr;gap:10px;min-height:44px;align-items:center;font-size:13px;margin:2px -8px;padding:0 8px;border-radius:8px;background:rgba(196,0,26,.06)">
          <span class="mono">${r}</span><span style="display:flex;flex-direction:column;gap:3px"><span style="display:flex;gap:6px;align-items:center"><span class="sw" style="background:#F26B1D"></span>#F26B1D</span><span style="display:flex;gap:6px;align-items:center"><span class="sw" style="background:#E4572E"></span>#E4572E</span></span>
          <span style="display:flex;flex-direction:column;gap:3px"><span>your rules</span><span>q3-board-review.pptx, slide 2</span></span></div>`
      return `<div style="display:grid;grid-template-columns:140px 150px 1fr;gap:10px;height:24px;align-items:center;font-size:13px;border-bottom:1px solid rgba(60,60,67,.07)">
        <span class="mono">${r}</span><span style="display:flex;gap:6px;align-items:center">${isColor ? `<span class="sw" style="background:${v}"></span>` : ''}${v}</span>
        <span class="${k === 'kept' ? 'muted' : ''}">${k === 'kept' ? 'Kept from ' + src : src}</span></div>`
    })
    .join('')}</div>`
}

export function reviewBody(conflict) {
  const rules = [
    ['Logo in the bottom-right corner of every slide except the cover', 'your rules'],
    ['One idea per slide, at most 4 bullets', 'your rules'],
    ['In charts, only the highlighted series uses the accent color', 'your rules'],
    ['Photos show people at work, in natural light', 'acme-brand-guide.pdf, p. 12'],
  ]
  return `<div style="display:grid;grid-template-columns:400px 1fr;gap:28px;margin-top:14px">
    <div style="display:flex;flex-direction:column;gap:14px">
      <div>${slide('acme', 'chart', 400)}<p class="muted small" style="margin:6px 0 0">Sample slide · not part of any deck</p></div>
      <div><h2 style="margin-bottom:6px">Rules in words</h2><div style="display:flex;flex-direction:column;gap:6px">${rules.map(([t, s]) => `<div style="font-size:13px;line-height:1.35">${t} <span class="muted small">· ${s}</span></div>`).join('')}</div></div>
      <div><h2 style="margin-bottom:6px">Brand files</h2><div style="display:flex;gap:8px">
        <div class="panel" style="flex:1;padding:8px 10px;display:flex;align-items:center;gap:8px;border-radius:10px">${acmeLogo(18)}<span class="muted small" style="margin-left:auto">Logo</span></div>
        <div class="panel" style="flex:1;padding:8px 10px;display:flex;align-items:center;gap:8px;border-radius:10px"><span style="font-family:Bahnschrift;font-weight:600;font-size:15px">Aa</span><span class="small">Bahnschrift SemiBold</span></div></div></div>
    </div>
    <div style="display:flex;flex-direction:column;gap:14px">
      <div><h2>Theme values</h2>${roleTable(conflict)}</div>
      <div><h2 style="margin-bottom:6px">Not used</h2><div class="small" style="display:flex;flex-direction:column;gap:4px">
        <span>q3-board-review.pptx, slides 14–22 · <span class="muted">Layouts. A design system has no layouts.</span></span>
        <span>acme-brand-guide.pdf, p. 15 · <span class="muted">Motion rules. DeckAgent cannot use them on slides.</span></span>
        <span>brand-film.mp4 · <span class="muted">Not a brand file type.</span></span></div>
        <p class="muted small" style="margin:8px 0 0;display:flex;gap:6px;align-items:center">${ic('info', 14)}DeckAgent may not have found every rule in your files.</p></div>
    </div></div>`
}
