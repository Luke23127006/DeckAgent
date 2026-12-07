// Screen D of the design-system flow. build.mjs writes it to html/D-brand-rules.html.
import { ic } from '../icons.mjs'
import { page, sidebar, steps } from '../shell.mjs'

export const name = 'D-brand-rules'

// D. Brand rules and brand files
const fileRow = (name, size, state, ok = true) =>
  `<div style="display:flex;align-items:center;gap:10px;height:40px;padding:0 12px;border-radius:10px;background:var(--fill)">
   ${ic(name.endsWith('.svg') ? 'image' : name.endsWith('.ttf') ? 'type' : 'file', 16, 'style="color:var(--mut)"')}<span style="font-size:13px">${name}</span><span class="muted small">${size}</span>
   <span style="margin-left:auto;display:flex;align-items:center;gap:6px;font-size:12px;${ok ? '' : 'color:var(--err)'}">${ok ? '<span class="mk-ok"></span>' : ic('x', 14)}${state}</span>
   <span class="iconbtn" style="width:24px;height:24px">${ic('x', 14)}</span></div>`

export const html = page(
  'D',
  `${sidebar({ active: 'ds' })}
<main class="main"><div class="head"><span class="crumb">Design systems</span>${ic('right', 13, 'style="color:var(--mut)"')}New design system</div>
<div class="body" style="flex-direction:column"><div class="scroll"><div class="col">
  ${steps(2)}
  <div style="display:flex;align-items:flex-end;gap:12px;margin-top:20px"><div><h1>Tell DeckAgent about the brand</h1>
  <p class="sub">Write the rules, add brand files, or both. DeckAgent proposes a design system and saves nothing until you save.</p></div>
  <span class="pill" style="margin-left:auto">Starts from DeckAgent Neutral<span class="btn link" style="height:auto;font-size:12px">Change</span></span></div>
  <div style="display:grid;grid-template-columns:1fr 300px;gap:24px;margin-top:20px">
    <div style="display:flex;flex-direction:column;gap:18px">
      <div><h2>Brand rules</h2>
      <div class="field focus" style="min-height:178px;line-height:1.6">Our accent color is Acme Orange #F26B1D. Text is near-black #1E1B18 on white.<br>Headings use Bahnschrift SemiBold. Body text uses Segoe UI.<br>Put the logo in the bottom-right corner of every slide except the cover.<br>Keep slides light: one idea per slide, at most 4 bullets.<br>In charts, only the highlighted series uses the accent color.<span style="display:inline-block;width:1.5px;height:17px;background:var(--accent);vertical-align:-3px;margin-left:1px"></span></div></div>
      <div><h2>Brand files</h2>
      <div style="border:1.5px dashed var(--line-strong);border-radius:12px;padding:14px 16px;display:flex;align-items:center;gap:12px;background:rgba(255,255,255,.35)">
        <span class="iconbtn on" style="width:36px;height:36px">${ic('upload', 18)}</span>
        <div><div style="font-size:14px"><b style="font-weight:600">Drop files here</b> or <span style="color:var(--accent-text)">browse</span></div><div class="muted small">Brand guide, presentation, logo, font file, or the design system package of another product.</div></div></div>
      <div style="display:flex;flex-direction:column;gap:6px;margin-top:10px">
        ${fileRow('acme-brand-guide.pdf', '4.2 MB', 'Ready')}
        ${fileRow('q3-board-review.pptx', '11.8 MB', 'Ready')}
        ${fileRow('acme-logo.svg', '18 KB', 'Ready')}
        ${fileRow('Bahnschrift-SemiBold.ttf', '310 KB', 'Ready')}
        ${fileRow('brand-film.mp4', '96 MB', 'Not a brand file type', false)}
      </div></div>
    </div>
    <div class="panel" style="padding:16px;align-self:start">
      <h2 style="margin-bottom:6px">Read with</h2>
      <div class="field" style="display:flex;align-items:center;gap:8px;font-size:13px"><span class="mono">deepseek-chat</span><span class="muted small">DeepSeek</span><span style="margin-left:auto" class="muted">${ic('down', 14)}</span></div>
      <p class="muted small" style="margin:10px 0 0">DeckAgent sends your rules and files to the provider of this model, and to no other service.</p>
      <div class="hair" style="margin:14px 0"></div>
      <h2 style="margin-bottom:6px">DeckAgent reads</h2>
      <div class="small" style="display:flex;flex-direction:column;gap:5px;color:var(--ink)">
        <span>· 15 theme values: colors, fonts, type sizes, spacing</span><span>· Rules in words: density, titles, hierarchy, charts, images</span><span>· Logo and font files</span></div>
      <p class="muted small" style="margin:10px 0 0">Layouts are not part of a design system. They come from the template.</p>
    </div>
  </div>
</div></div>
<div class="foot"><span class="btn ghost">${ic('left', 14)}Back</span><span class="sp"></span><span class="note">Decks do not change.</span><span class="btn primary">Read brand rules</span></div>
</div></main>`,
)
