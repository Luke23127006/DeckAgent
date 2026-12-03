// Screen I of the design-system flow. build.mjs writes it to html/I-choose-design-system.html.
import { DS, slide, swatches } from '../data.mjs'
import { interview } from '../parts/interview.mjs'
import { composer, page, sidebar } from '../shell.mjs'

export const name = 'I-choose-design-system'

// I. Design system question in the interview
const dsOpt = (key, sel, meta) =>
  `<div style="display:flex;align-items:center;gap:12px;padding:5px 10px;border-radius:10px;${sel ? 'background:var(--accent-soft)' : ''}">
   <span style="width:16px;height:16px;border-radius:50%;border:${sel ? '5px solid var(--accent-fill)' : '1.5px solid var(--line-strong)'};background:#fff;flex:none"></span>
   ${slide(key, 'cover', 64)}<span style="font-size:14px;font-weight:${sel ? 600 : 400}">${DS[key].name}</span>${meta}<span style="margin-left:auto">${swatches(DS[key], 4)}</span></div>`

export const html = page(
  'I',
  `${sidebar({ active: 'q4' })}
<main class="main"><div class="head">Q4 business review</div>
<div class="body"><div class="scroll" style="display:flex;flex-direction:column">
  <div class="conv" style="flex:1;justify-content:flex-end;padding-bottom:10px">
    <div class="rec wait"><span class="bars"><i></i><i></i><i></i></span><span class="code">Request 2</span><span>Waiting for your answers</span></div>
  </div>
  <div style="width:760px;margin:0 auto">${interview({
    pos: 10,
    total: 10,
    answered: ['Audience: Leadership team', 'Duration: 15 min', 'Purpose: Decide the Q1 budget', 'Sources: Chat documents', 'Language: English', 'Images: No images', 'Format: HTML', 'Template: HTML Basic'],
    question: 'Which design system should the slides use?',
    help: 'It sets the colors, fonts and rules of the slides. The template HTML Basic sets the layouts.',
    options:
      dsOpt('acme', true, '<span class="pill blue" style="height:20px">Matches “our Acme brand”</span>') +
      dsOpt('neutral', false, '<span class="muted small">Default</span>') +
      dsOpt('garden', false, '<span class="muted small">Yours</span>') +
      dsOpt('slate', false, '<span class="muted small">Built-in</span>') +
      `<div style="padding:4px 10px"><span class="btn link" style="height:24px;padding:0">Manage design systems</span></div>`,
    foot: 'Press Send to give the selected answers to DeckAgent.',
  })}</div>
  ${composer({ ph: 'Describe the deck or answer the questions…', mode: 'Deck', canSend: true })}
</div></div></main>`,
)
