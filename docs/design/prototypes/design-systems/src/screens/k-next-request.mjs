// Screen K of the design-system flow. build.mjs writes it to html/K-next-request.html.
import { ic } from '../icons.mjs'
import { composer, deckPanel, page, sidebar } from '../shell.mjs'

export const name = 'K-next-request'

// K. Next request: change the design system of the deck
export const html = page(
  'K',
  `${sidebar({ active: 'q4' })}
<main class="main"><div class="head">Q4 business review</div>
<div class="body"><div class="scroll" style="display:flex;flex-direction:column">
  <div class="conv narrow" style="flex:1;justify-content:flex-end;padding-bottom:16px">
    <div class="rec"><span class="mk-ok"></span><span class="code">Request 3</span><span>Completed</span></div>
    <div class="msg-user">Make the accent on slide 4 a deeper orange, #D9480F, for the whole deck.</div>
    <div class="rec"><span class="mk-ok"></span><span class="code">Request 4</span><span>Completed</span></div>
    <div class="msg-ai" style="font-size:14px">The theme had no #D9480F. You chose to put it in the deck theme as color.accent. Acme Brand did not change.</div>
    <div class="msg-user">Use Garden Editorial for this deck.</div>
    <div class="rec"><span class="mk-ok"></span><span class="code">Request 5</span><span>Completed</span></div>
    <div class="glass" style="padding:14px 16px;font-size:14px">
      <div style="font-weight:600">The deck now uses Garden Editorial.</div>
      <div style="margin-top:6px">Content, slide order and the design changes on single slides stay as they were.</div>
      <div style="margin-top:8px;display:flex;align-items:center;gap:8px;font-size:13px"><span class="muted">Replaced in the deck theme:</span><span class="mono">color.accent</span><span class="sw" style="background:#D9480F"></span>#D9480F ${ic('right', 13)} <span class="sw" style="background:#2F6F4F"></span>#2F6F4F</div>
      <div style="margin-top:8px;display:flex;align-items:center;gap:8px;font-size:13px"><span class="mk-ok"></span>Checked all 6 slides again: all passed.</div>
    </div>
  </div>
  ${composer({ ph: 'Describe the changes that you want for the slides…', mode: 'Deck', narrow: true })}
</div>${deckPanel('garden')}</div></main>`,
)
