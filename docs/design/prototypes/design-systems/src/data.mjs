// The demo data of the mockups: five design systems, their swatches, the Acme logo and the sample slides.

export const DS = {
  neutral: { name: 'DeckAgent Neutral', bg: '#FFFFFF', surface: '#F4F5F7', text: '#1D1D1F', muted: '#5F6368', accent: '#0066CC', on: '#FFFFFF', border: '#E3E5E8', hf: "'Segoe UI Variable Display','Segoe UI'", hw: 600, bf: "'Segoe UI'" },
  slate: { name: 'DeckAgent Slate', bg: '#11161F', surface: '#1B2230', text: '#F2F4F8', muted: '#9AA4B5', accent: '#5CC8FF', on: '#0B1220', border: '#2A3344', hf: "'Segoe UI Variable Display','Segoe UI'", hw: 600, bf: "'Segoe UI'" },
  signal: { name: 'DeckAgent Signal', bg: '#FFFFFF', surface: '#FFF1EE', text: '#191919', muted: '#5E5E5E', accent: '#D93A2B', on: '#FFFFFF', border: '#EADAD6', hf: "'Franklin Gothic Medium','Segoe UI'", hw: 400, bf: "'Segoe UI'" },
  acme: { name: 'Acme Brand', bg: '#FFFFFF', surface: '#FFF4EC', text: '#1E1B18', muted: '#6B625C', accent: '#F26B1D', on: '#FFFFFF', border: '#EADFD6', hf: "'Bahnschrift'", hw: 600, bf: "'Segoe UI'", logo: true },
  garden: { name: 'Garden Editorial', bg: '#F6F3EC', surface: '#EAE5D8', text: '#1F2A24', muted: '#5C665F', accent: '#2F6F4F', on: '#FFFFFF', border: '#D8D1C0', hf: 'Georgia', hw: 400, bf: "'Segoe UI'" },
}

const swatchKeys = ['bg', 'surface', 'text', 'accent', 'muted']

export const swatches = (d, n = 5) => `<span class="swatches">${swatchKeys.slice(0, n).map(k => `<span class="sw" style="background:${d[k]}"></span>`).join('')}</span>`

export const acmeLogo = (h = 40, color = '#F26B1D', ink = '#1E1B18') =>
  `<svg viewBox="0 0 120 32" style="height:${h}px"><path d="M14 3 26 27H2Z" fill="${color}" stroke="${color}" stroke-width="3" stroke-linejoin="round"/><text x="34" y="25" font-family="Bahnschrift" font-weight="700" font-size="24" letter-spacing="1" fill="${ink}">ACME</text></svg>`

// Slide content authored at 1280x720 and scaled down.
export function slide(key, kind, w) {
  const d = DS[key]
  const s = w / 1280
  const H = (size, txt, color = d.text) =>
    `<div style="font-family:${d.hf};font-weight:${d.hw};font-size:${size}px;line-height:1.1;color:${color};letter-spacing:-.01em">${txt}</div>`
  const B = (size, txt, color = d.text) => `<div style="font-family:${d.bf};font-size:${size}px;line-height:1.4;color:${color}">${txt}</div>`
  const logo = d.logo && kind !== 'cover' ? `<div style="position:absolute;right:56px;bottom:40px">${acmeLogo(34)}</div>` : ''
  const foot = `<div style="position:absolute;left:96px;bottom:44px;font:20px ${d.bf};color:${d.muted}">Q4 business review</div>`
  let body = ''
  if (kind === 'cover') {
    body = `<div style="position:absolute;inset:0;background:${d.bg}"></div>
      <div style="position:absolute;left:96px;top:0;width:12px;height:300px;background:${d.accent}"></div>
      <div style="position:absolute;left:96px;top:300px;right:120px">${H(84, 'Q4 business review')}<div style="height:22px"></div>${B(30, 'Results, risks and the Q1 budget decision', d.muted)}</div>
      <div style="position:absolute;left:96px;bottom:60px;font:22px ${d.bf};color:${d.muted}">Leadership team · 15 minutes</div>`
  } else if (kind === 'bullets') {
    const items = ['Revenue grew 12% over Q3', 'Two enterprise renewals moved to Q1', 'Support load fell after the self-serve launch', 'Hiring stayed within plan']
    body = `<div style="position:absolute;inset:0;background:${d.bg}"></div>
      <div style="position:absolute;left:96px;top:96px;right:96px">${H(56, 'What happened in Q4')}
      <div style="margin-top:44px;display:flex;flex-direction:column;gap:26px">${items.map(t => `<div style="display:flex;gap:22px;align-items:baseline"><span style="width:14px;height:14px;border-radius:3px;background:${d.accent};flex:none;transform:translateY(-3px)"></span>${B(32, t)}</div>`).join('')}</div></div>${foot}`
  } else if (kind === 'figures') {
    const f = [['$4.8M', 'Revenue'], ['+12%', 'Over Q3'], ['93%', 'Renewal rate']]
    body = `<div style="position:absolute;inset:0;background:${d.bg}"></div>
      <div style="position:absolute;left:96px;top:96px;right:96px">${H(56, 'Q4 in three numbers')}
      <div style="margin-top:80px;display:grid;grid-template-columns:repeat(3,1fr);gap:32px">${f.map(([v, l]) => `<div style="border-top:4px solid ${d.accent};padding-top:24px">${H(96, v, d.text)}<div style="height:10px"></div>${B(28, l, d.muted)}</div>`).join('')}</div></div>${foot}`
  } else if (kind === 'chart') {
    const v = [52, 61, 58, 74]
    body = `<div style="position:absolute;inset:0;background:${d.bg}"></div>
      <div style="position:absolute;left:96px;top:96px;right:96px">${H(56, 'Revenue by quarter')}
      <div style="margin-top:56px;height:340px;display:flex;align-items:flex-end;gap:56px;border-bottom:2px solid ${d.border};padding:0 40px">${v.map((x, i) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:12px">${B(24, '$' + (x / 16).toFixed(1) + 'M', i === 3 ? d.text : d.muted)}<div style="width:100%;height:${x * 4}px;border-radius:6px 6px 0 0;background:${i === 3 ? d.accent : d.surface};box-shadow:inset 0 0 0 1px ${d.border}"></div></div>`).join('')}</div>
      <div style="display:flex;gap:56px;padding:12px 40px 0">${['Q1', 'Q2', 'Q3', 'Q4'].map(q => `<div style="flex:1;text-align:center">${B(22, q, d.muted)}</div>`).join('')}</div></div>`
  } else if (kind === 'twocol') {
    body = `<div style="position:absolute;inset:0;background:${d.bg}"></div>
      <div style="position:absolute;left:96px;top:96px;right:96px">${H(56, 'Risks and responses')}
      <div style="margin-top:48px;display:grid;grid-template-columns:1fr 1fr;gap:32px">${[['Renewals slip', 'Two deals moved to Q1. Account owners meet both customers in January.'], ['Support cost', 'Self-serve cut tickets by a third. Keep the team size flat.']].map(([h, t]) => `<div style="background:${d.surface};border:1px solid ${d.border};border-radius:16px;padding:36px">${H(36, h)}<div style="height:16px"></div>${B(26, t, d.muted)}</div>`).join('')}</div></div>${foot}`
  } else if (kind === 'close') {
    body = `<div style="position:absolute;inset:0;background:${d.accent}"></div>
      <div style="position:absolute;left:96px;top:250px;right:96px">${H(72, 'Decision: approve the Q1 budget', d.on)}<div style="height:20px"></div>${B(30, 'Proposal: hold spend flat, move two hires to Q2', d.on)}</div>`
  }
  return `<div class="slide" style="width:${w}px;height:${Math.round(w * 9 / 16)}px"><div class="inner" style="transform:scale(${s})">${body}${logo}</div></div>`
}
