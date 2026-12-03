// Screen G of the design-system flow. build.mjs writes it to html/G-name-and-save.html.
import { ic } from '../icons.mjs'
import { reviewBody } from '../parts/review.mjs'
import { page, sidebar, steps } from '../shell.mjs'

export const name = 'G-name-and-save'

export const html = page(
  'G',
  `${sidebar({ active: 'ds' })}
<main class="main"><div class="head"><span class="crumb">Design systems</span>${ic('right', 13, 'style="color:var(--mut)"')}New design system</div>
<div class="body" style="flex-direction:column"><div class="scroll"><div class="col">
  ${steps(4)}
  <div style="display:flex;align-items:flex-start;gap:16px;margin-top:16px">
    <div><h1>Name and save</h1><p class="sub">15 theme values · 4 rules in words · 2 brand files. Saving changes no deck and no other design system.</p></div></div>
  ${reviewBody(false)}
</div></div>
<div class="foot" style="height:76px">
  <div style="display:flex;flex-direction:column;gap:4px;width:340px"><span class="small" style="font-weight:500">Name</span>
  <div class="field focus" style="height:34px;padding:6px 10px;font-size:14px">Acme Brand<span style="display:inline-block;width:1.5px;height:16px;background:var(--accent);vertical-align:-3px;margin-left:1px"></span></div></div>
  <span class="note" style="align-self:flex-end;padding-bottom:9px">Each design system has its own name.</span>
  <span class="sp"></span><span class="btn ghost">${ic('left', 14)}Review</span><span class="btn primary">Save design system</span></div>
</div></main>`,
)
