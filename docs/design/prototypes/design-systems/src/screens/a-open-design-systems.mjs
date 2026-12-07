// Screen A of the design-system flow. build.mjs writes it to html/A-open-design-systems.html.
import { ic } from '../icons.mjs'
import { composer, page, sidebar } from '../shell.mjs'

export const name = 'A-open-design-systems'

// A. Open the Design systems screen (entry point from a chat with a draft)
export const html = page(
  'A',
  `${sidebar({ active: 'q4', hover: true })}
<main class="main"><div class="head">Q4 business review</div>
<div class="body"><div class="scroll" style="display:flex;flex-direction:column">
  <div class="conv" style="flex:1">
    <div class="msg-user">Can you summarise the attached Q4 numbers in three lines?</div>
    <div class="rec"><span class="mk-ok"></span><span class="code">Request 1</span><span>Completed</span></div>
    <div class="msg-ai">Revenue was $4.8M, 12% above Q3. Two enterprise renewals moved to Q1, so bookings were below plan. Support tickets fell by a third after the self-serve launch.</div>
  </div>
  ${composer({
    text: 'Make a 6-slide deck for the Q4 business review for the leadership team. Use the attached numbers and our Acme brand.',
    att: `<div class="att">${ic('file', 15)}q4-numbers.xlsx<span class="mk-ok"></span><span class="muted small">Ready</span></div>`,
    mode: 'Deck',
    canSend: true,
  })}
</div></div></main>`,
  `<div class="tip" style="top:58px">Colors, fonts and rules for the look of slides · Your draft stays here</div>`,
)
