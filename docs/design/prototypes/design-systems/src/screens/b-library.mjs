// Screen B of the design-system flow. build.mjs writes it to html/B-library.html.
import { DS, slide, swatches } from '../data.mjs'
import { ic } from '../icons.mjs'
import { page, sidebar } from '../shell.mjs'

export const name = 'B-library'

// B. Library
const card = (key, meta, { badge = '', menu = false, builtin = false } = {}) => {
  const d = DS[key]
  return `<div class="glass" style="padding:12px;border-radius:16px;position:relative">
  ${slide(key, key === 'garden' ? 'twocol' : key === 'acme' ? 'bullets' : 'cover', 280)}
  <div style="display:flex;align-items:center;gap:8px;margin-top:12px"><b style="font-size:15px;font-weight:600">${d.name}</b>${badge}
    <span style="margin-left:auto" class="iconbtn ${menu ? 'on' : ''}">${ic('more', 18)}</span></div>
  <div style="display:flex;align-items:center;gap:10px;margin-top:4px">${swatches(d)}<span class="muted small">${meta}</span></div>
  ${menu ? `<div class="glass" style="position:absolute;right:8px;bottom:52px;width:200px;padding:6px;box-shadow:var(--pop);background:rgba(255,255,255,.94);z-index:5">
    <div class="row">${ic('pencil')}Edit</div><div class="row">${ic('copy')}New from this</div><div class="hair" style="margin:4px 6px"></div><div class="row" style="color:var(--err)">${ic('trash')}<span style="color:var(--err)">Delete</span></div></div>` : ''}
  ${builtin ? '' : ''}
</div>`
}

export const html = page(
  'B',
  `${sidebar({ active: 'ds' })}
<main class="main"><div class="head">Design systems</div>
<div class="body"><div class="scroll"><div class="col">
  <div style="display:flex;align-items:flex-start;gap:16px">
    <div><h1>Design systems</h1><p class="sub">Colors, fonts and rules for the look of slides. A deck uses one design system. Layouts come from the template, not from here.</p></div>
    <span class="btn primary" style="margin-left:auto;margin-top:2px">${ic('plus', 15)}New design system</span>
  </div>
  <div style="margin-top:28px"><h2>Built-in</h2>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:16px">
      ${card('neutral', 'Built-in', { badge: '<span class="pill blue">' + ic('check', 12) + 'Default</span>' })}
      ${card('slate', 'Built-in')}
      ${card('signal', 'Built-in')}
    </div>
    <p class="muted small" style="margin:10px 0 0;display:flex;gap:6px;align-items:center">${ic('info', 14)}Built-in design systems never change. To change one, start a new design system from it.</p>
  </div>
  <div style="margin-top:26px"><h2>Yours</h2>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:16px">
      ${card('acme', 'Saved Nov 28', { menu: true })}
      ${card('garden', 'Saved Nov 12')}
    </div>
  </div>
</div></div></div></main>`,
)
