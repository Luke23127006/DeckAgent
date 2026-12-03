// The interview card of a new deck, used by screens H and I.
import { ic } from '../icons.mjs'

// H. Interview of a new deck
const pillA = t => `<span class="pill">${ic('check', 12)}${t}</span>`

export function interview({ pos, total, question, help, options, answered, foot }) {
  return `<div class="glass" style="padding:14px 16px;margin-bottom:10px">
   <div style="display:flex;align-items:center;gap:8px"><b style="font-size:13px;font-weight:600">Open questions</b><span class="muted small">${pos} of ${total}</span>
   <span style="margin-left:auto" class="btn link" >Skip the remaining questions</span></div>
   <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">${answered.map(pillA).join('')}</div>
   <div style="font-size:15px;font-weight:600;margin-top:12px">${question}</div>
   ${help ? `<div class="muted small" style="margin-top:2px">${help}</div>` : ''}
   <div style="display:flex;flex-direction:column;gap:2px;margin-top:8px">${options}</div>
   <div style="display:flex;align-items:center;gap:8px;margin-top:10px"><span class="btn">${ic('left', 14)}Back</span><span class="btn">Next${ic('right', 14)}</span><span class="muted small" style="margin-left:auto">${foot}</span></div></div>`
}
