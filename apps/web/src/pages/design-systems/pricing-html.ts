import type { PricingContent, PricingLayout, DesignSystemView } from '@deckagent/host-contracts'
import { slideCsp } from '../../components/slide-frame.tsx'
import { pricingText as text } from '../../text.ts'

function escapeText(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function font(value: string) {
  return /^[\p{L}\p{N}\s,'"-]+$/u.test(value) ? value : 'system-ui, sans-serif'
}

/** The preview and the HTML download use the same static slide. Only the decoded theme supplies colors. */
export function pricingHtml(theme: DesignSystemView['theme'], layout: PricingLayout, content: PricingContent) {
  const title = escapeText(content.title)
  const accent = theme['color.accent']
  const surface = theme['color.surface']
  const line = theme['color.border']
  const parts = content.plans
    .map((plan, index) => {
      const selected = index === content.featured ? ' class="selected"' : ''
      const label = escapeText(plan.label)
      const price = Number.isFinite(plan.value) ? String(plan.value) : '–'
      const unit = escapeText(plan.unit)
      const value = '<b>' + price + '</b> <small>' + unit + '</small>'
      if (layout === 'table') return '<tr' + selected + '><th scope="row">' + label + '</th><td>' + value + '</td></tr>'
      const size = Math.min(4.9, 30 / price.length)
      return (
        '<article' +
        selected +
        '><span>' +
        String(index + 1).padStart(2, '0') +
        '</span><h2>' +
        label +
        '</h2><div style="font-size:' +
        size +
        'vw">' +
        value +
        '</div></article>'
      )
    })
    .join('')
  const body =
    layout === 'table'
      ? '<table><thead><tr><th>' +
        text.plans +
        '</th><th>' +
        text.amount +
        '</th></tr></thead><tbody>' +
        parts +
        '</tbody></table>'
      : '<section>' + parts + '</section>'
  return `<meta charset="utf-8"><title>${title}</title><style>
 *{box-sizing:border-box}body{margin:0;background:${theme['color.background']};color:${theme['color.text']};font-family:${font(theme['font.body'])}}
 main{display:grid;align-content:center;gap:4vw;min-height:56.25vw;padding:4vw 6vw}
 h1,h2{margin:0;font-family:${font(theme['font.heading'])};line-height:1.1;overflow-wrap:anywhere}
 h1{font-size:${content.title.length > 36 ? 3.8 : 5.4}vw;letter-spacing:-.035em}
 h1:before{content:"";display:block;background:${accent};width:6vw;height:.6vw;margin-bottom:1.8vw}
 section{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1.5vw}
 article,table{background:${surface};border:.12vw solid ${line};border-radius:1.7vw;overflow:hidden}
 article{display:flex;flex-direction:column;min-height:25vw;padding:2.3vw;gap:1.4vw}
 span{font-size:1.5vw;font-weight:600;opacity:.8}
 h2{font-size:2.55vw}
 article div{margin-top:auto}
 small{font-size:1.65vw;font-weight:500;overflow-wrap:anywhere}
 article small{display:block;margin-top:.45vw}
 .selected{background:${accent};color:${theme['color.onAccent']}}
 table{border-spacing:0;width:100%;table-layout:fixed;font-size:2.4vw;text-align:left}
 td,th{padding:1.6vw 3vw;overflow-wrap:anywhere;line-height:1.2}
 tr>:last-child{text-align:right}
 thead{color:${theme['color.muted']};font-size:1.6vw}
 tbody tr:not(.selected)>*{border-top:.1vw solid ${line}}
 </style><main><h1>${title}</h1>${body}</main>`
}

export function downloadPricing(html: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob(['<!doctype html>', slideCsp, html], { type: 'text/html;charset=utf-8' }))
  link.download = 'pricing.html'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
