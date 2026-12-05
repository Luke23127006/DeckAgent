// Screen C of the design-system flow. build.mjs writes it to html/C-start-from.html.
import { DS, slide, swatches } from '../data.mjs'
import { ic } from '../icons.mjs'
import { page, sidebar, steps } from '../shell.mjs'

export const name = 'C-start-from'

// C. Choose the starting point
const optRow = (key, sel, meta) =>
  `<div style="display:flex;align-items:center;gap:12px;padding:8px 10px;border-radius:10px;${sel ? 'background:var(--accent-soft)' : ''}">
   <span style="width:16px;height:16px;border-radius:50%;border:${sel ? '5px solid var(--accent-fill)' : '1.5px solid var(--line-strong)'};background:#fff;flex:none"></span>
   ${slide(key, 'cover', 72)}<b style="font-size:14px;font-weight:${sel ? 600 : 500}">${DS[key].name}</b>${meta}<span style="margin-left:auto">${swatches(DS[key])}</span></div>`

const radio = (on, title, desc, inner = '') =>
  `<div class="glass" style="padding:16px 18px;${on ? 'box-shadow:0 0 0 2px rgba(0,102,204,.55),var(--lift)' : ''}">
  <div style="display:flex;gap:12px"><span style="width:18px;height:18px;margin-top:2px;border-radius:50%;border:${on ? '5px solid var(--accent-fill)' : '1.5px solid var(--line-strong)'};background:#fff;flex:none"></span>
  <div style="flex:1"><b style="font-size:15px;font-weight:600">${title}</b><div class="muted" style="font-size:13px">${desc}</div>${inner}</div></div></div>`

export const html = page(
  'C',
  `${sidebar({ active: 'ds' })}
<main class="main"><div class="head"><span class="crumb">Design systems</span>${ic('right', 13, 'style="color:var(--mut)"')}New design system</div>
<div class="body" style="flex-direction:column"><div class="scroll"><div class="col" style="width:760px">
  ${steps(1)}
  <h1 style="margin-top:20px">Where should the new design system start?</h1>
  <p class="sub">The new design system copies every value of its starting point. Each value you do not change stays as it is, so the design system is complete from the start.</p>
  <div style="display:flex;flex-direction:column;gap:12px;margin-top:22px">
    ${radio(true, 'A design system', 'Built-in or one of yours.', `<div style="margin-top:12px;display:flex;flex-direction:column;gap:2px">
      ${optRow('neutral', true, '<span class="pill blue" style="height:20px">Default</span>')}
      ${optRow('slate', false, '<span class="muted small">Built-in</span>')}
      ${optRow('signal', false, '<span class="muted small">Built-in</span>')}
      ${optRow('acme', false, '<span class="muted small">Yours</span>')}
      ${optRow('garden', false, '<span class="muted small">Yours</span>')}</div>`)}
    ${radio(false, 'The theme of a deck', 'Takes the colors and fonts of a deck, with the ones you set in its theme. It takes no text, images or slides. 3 chats have a deck.')}
  </div>
</div></div>
<div class="foot"><span class="note">Nothing is saved until you save. Decks and your chat drafts do not change.</span><span class="sp"></span><span class="btn ghost">Cancel</span><span class="btn primary">Continue</span></div>
</div></main>`,
)
