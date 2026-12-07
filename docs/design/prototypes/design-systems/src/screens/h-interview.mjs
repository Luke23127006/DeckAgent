// Screen H of the design-system flow. build.mjs writes it to html/H-interview.html.
import { interview } from '../parts/interview.mjs'
import { composer, page, sidebar } from '../shell.mjs'

export const name = 'H-interview'

const textOpt = (t, sel, desc = '') =>
  `<div style="display:flex;align-items:center;gap:10px;min-height:36px;padding:4px 10px;border-radius:10px;${sel ? 'background:var(--accent-soft)' : ''}">
   <span style="width:16px;height:16px;border-radius:50%;border:${sel ? '5px solid var(--accent-fill)' : '1.5px solid var(--line-strong)'};background:#fff;flex:none"></span><span style="font-size:14px">${t}</span>${desc ? `<span class="muted small">${desc}</span>` : ''}</div>`

export const html = page(
  'H',
  `${sidebar({ active: 'q4' })}
<main class="main"><div class="head">Q4 business review</div>
<div class="body"><div class="scroll" style="display:flex;flex-direction:column">
  <div class="conv" style="flex:1">
    <div class="msg-user">Make a 6-slide deck for the Q4 business review for the leadership team. Use the attached numbers and our Acme brand.</div>
    <div class="rec wait"><span class="bars"><i></i><i></i><i></i></span><span class="code">Request 2</span><span>Waiting for your answers</span></div>
    <div class="msg-ai">Before I propose an outline, I need a few answers. You can skip any question; I will state the assumption I use instead.</div>
  </div>
  <div style="width:760px;margin:0 auto">${interview({
    pos: 2,
    total: 10,
    answered: ['Topic: Q4 business review'],
    question: 'Who will watch this presentation?',
    help: '',
    options: textOpt('Leadership team', true, 'from your request') + textOpt('All employees', false) + textOpt('Investors', false) + textOpt('Other…', false),
    foot: 'Next: Duration, Purpose, Sources, Language, Images, Format, Template, Design system',
  })}</div>
  ${composer({ ph: 'Describe the deck or answer the questions…', mode: 'Deck' })}
</div></div></main>`,
)
