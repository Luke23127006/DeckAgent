// Screen E of the design-system flow. build.mjs writes it to html/E-reading.html.
import { ic } from '../icons.mjs'
import { found } from '../parts/review.mjs'
import { page, sidebar, steps } from '../shell.mjs'

export const name = 'E-reading'

// E. Reading and proposing
const act = (mk, text, meta = '') =>
  `<div class="rec" style="background:${mk === 'run' ? 'var(--accent-soft)' : 'var(--fill)'}">${mk === 'ok' ? '<span class="mk-ok"></span>' : mk === 'run' ? '<span class="mk-run"></span>' : '<span class="mk-wait"></span>'}<span>${text}</span><span class="muted small" style="margin-left:auto">${meta}</span></div>`

export const html = page(
  'E',
  `${sidebar({ active: 'ds' })}
<main class="main"><div class="head"><span class="crumb">Design systems</span>${ic('right', 13, 'style="color:var(--mut)"')}New design system</div>
<div class="body" style="flex-direction:column"><div class="scroll"><div class="col">
  ${steps(2)}
  <h1 style="margin-top:20px">Reading your brand rules</h1>
  <p class="sub" style="display:flex;align-items:center;gap:8px"><span class="mk-run"></span>Running · 0:24 · deepseek-chat</p>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-top:22px">
    <div><h2>Activity</h2><div style="display:flex;flex-direction:column;gap:6px">
      ${act('ok', 'Read your brand rules', '5 rules')}
      ${act('ok', 'Read acme-brand-guide.pdf', '18 pages')}
      ${act('run', 'Read q3-board-review.pptx', 'slide 7 of 22')}
      ${act('wait', 'Read acme-logo.svg')}
      ${act('wait', 'Read Bahnschrift-SemiBold.ttf')}
      ${act('wait', 'Propose the design system and a sample slide')}
    </div></div>
    <div><h2>Found so far</h2><div class="panel" style="padding:10px 14px">
      ${found('color.accent', '#F26B1D', '#F26B1D', 'your rules')}
      ${found('color.text', '#1E1B18', '#1E1B18', 'your rules')}
      ${found('color.surface', '#FFF4EC', '#FFF4EC', 'brand guide, p. 6')}
      ${found('color.muted', '#6B625C', '#6B625C', 'brand guide, p. 6')}
      ${found('font.heading', '', 'Bahnschrift SemiBold', 'your rules')}
      ${found('font.body', '', 'Segoe UI', 'your rules')}
      ${found('type.lineHeight', '', '1.35', 'brand guide, p. 9')}
      <div class="hair" style="margin:8px 0"></div>
      <p class="muted small" style="margin:0">Values that DeckAgent does not find stay as they are in DeckAgent Neutral.</p>
    </div></div>
  </div>
</div></div>
<div class="foot"><span class="note">Nothing is saved yet. Decks do not change.</span><span class="sp"></span><span class="btn">${ic('stop', 14)}Stop</span></div>
</div></main>`,
)
