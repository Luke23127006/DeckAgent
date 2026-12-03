// Screen F of the design-system flow. build.mjs writes it to html/F-review.html.
import { ic } from '../icons.mjs'
import { reviewBody } from '../parts/review.mjs'
import { page, sidebar, steps } from '../shell.mjs'

export const name = 'F-review'

export const html = page(
  'F',
  `${sidebar({ active: 'ds' })}
<main class="main"><div class="head"><span class="crumb">Design systems</span>${ic('right', 13, 'style="color:var(--mut)"')}New design system</div>
<div class="body" style="flex-direction:column"><div class="scroll"><div class="col">
  ${steps(3)}
  <div style="display:flex;align-items:flex-start;gap:16px;margin-top:16px">
    <div><h1>Review the proposed design system</h1><p class="sub">Starts from DeckAgent Neutral. Each value shows where it comes from.</p></div></div>
  <div class="panel" style="margin-top:14px;padding:12px 14px;display:flex;gap:12px;align-items:center;background:rgba(255,255,255,.8)">
    <span style="color:var(--err)">${ic('alert', 18)}</span>
    <div style="font-size:13px;flex:1"><b style="font-weight:600">color.accent has two values.</b> Your rules: #F26B1D. q3-board-review.pptx, slide 2: #E4572E. DeckAgent does not choose.</div>
    <span class="btn">Answer in brand rules</span></div>
  ${reviewBody(true)}
</div></div>
<div class="foot"><span class="btn ghost">${ic('left', 14)}Brand rules</span><span class="sp"></span><span class="note">You can save when no rules disagree.</span><span class="btn disabled">Continue to save</span></div>
</div></main>`,
)
