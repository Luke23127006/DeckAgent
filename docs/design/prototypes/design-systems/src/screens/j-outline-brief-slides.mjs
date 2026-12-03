// Screen J of the design-system flow. build.mjs writes it to html/J-outline-brief-slides.html.
import { DS, swatches } from '../data.mjs'
import { ic } from '../icons.mjs'
import { composer, deckPanel, page, sidebar } from '../shell.mjs'

export const name = 'J-outline-brief-slides'

// J. Outline + Brief confirmed, slides built with the theme
export const html = page(
  'J',
  `${sidebar({ active: 'q4' })}
<main class="main"><div class="head">Q4 business review</div>
<div class="body"><div class="scroll" style="display:flex;flex-direction:column">
  <div class="conv narrow" style="flex:1">
    <div class="glass" style="padding:14px 16px">
      <div style="display:flex;align-items:center;gap:8px"><b style="font-size:13px;font-weight:600">Outline proposal</b><span class="pill">${ic('check', 12)}Confirmed - read-only</span><span class="muted small" style="margin-left:auto">Outline v1 - 6 slides - Brief v1</span></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 24px;margin-top:10px;font-size:13px">
        <span>1. Q4 business review</span><span>4. Revenue by quarter</span><span>2. What happened in Q4</span><span>5. Risks and responses</span><span>3. Q4 in three numbers</span><span>6. Decision: approve the Q1 budget</span></div>
      <div class="hair" style="margin:12px 0"></div>
      <div style="display:flex;align-items:center;gap:6px;font-size:13px;font-weight:600">${ic('down', 14)}Current Brief - v1 and assumptions</div>
      <div style="display:grid;grid-template-columns:130px 1fr;gap:3px 12px;margin-top:8px;font-size:13px">
        <span class="muted">Audience</span><span>Leadership team</span>
        <span class="muted">Duration</span><span>15 minutes</span>
        <span class="muted">Format</span><span>HTML</span>
        <span class="muted">Design</span><span style="display:flex;align-items:center;gap:8px">Template: HTML Basic - Design System: <b style="font-weight:600">Acme Brand</b>${swatches(DS.acme, 4)}</span>
        <span class="muted">Assumption</span><span>Revenue figures come from q4-numbers.xlsx only.</span>
      </div>
    </div>
    <div class="rec"><span class="mk-ok"></span><span class="code">Request 3</span><span>Completed</span></div>
    <div class="msg-ai">I made 6 slides from the confirmed outline with the Acme Brand design system. Every color and font comes from the deck theme, and all slides passed the checks.</div>
  </div>
  ${composer({ ph: 'Describe the changes that you want for the slides…', mode: 'Deck', narrow: true })}
</div>${deckPanel('acme')}</div></main>`,
)
