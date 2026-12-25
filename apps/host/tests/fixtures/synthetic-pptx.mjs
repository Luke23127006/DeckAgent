// Builds PPTX files in memory for the Host tests and the PowerPoint inheritance checks.
import { posix } from 'node:path'
import { TextReader, Uint8ArrayReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js'
import { encodePng } from '../../../../scripts/lib/png.mjs'

export const syntheticTheme = {
  name: 'Synthetic',
  major: 'Georgia',
  minor: 'Verdana',
  colors: {
    dk1: '222222',
    lt1: 'FFFFFF',
    dk2: '1F2A44',
    lt2: 'EEF1F5',
    accent1: '0B6E4F',
    accent2: 'C8553D',
    accent3: 'F2A541',
    accent4: '3D5A80',
    accent5: '98C1D9',
    accent6: '6C757D',
    hlink: '0563C1',
    folHlink: '954F72',
  },
}

export const officeTheme = {
  name: 'Office Theme',
  major: 'Calibri Light',
  minor: 'Calibri',
  colors: {
    dk1: '000000',
    lt1: 'FFFFFF',
    dk2: '44546A',
    lt2: 'E7E6E6',
    accent1: '4472C4',
    accent2: 'ED7D31',
    accent3: 'A5A5A5',
    accent4: 'FFC000',
    accent5: '5B9BD5',
    accent6: '70AD47',
    hlink: '0563C1',
    folHlink: '954F72',
  },
}

const drawing = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const ns = `xmlns:a="${drawing}" xmlns:r="${rel}" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"`
const relsType = 'application/vnd.openxmlformats-package.relationships+xml'
const presentationType = kind => `application/vnd.openxmlformats-officedocument.presentationml.${kind}+xml`

const escapeXml = text =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

function contentTypes(parts) {
  const overrides = parts.map(([name, type]) => `<Override PartName="/${name}" ContentType="${type}"/>`).join('')
  return `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
    <Default Extension="rels" ContentType="${relsType}"/>
    <Default Extension="xml" ContentType="application/xml"/>
    <Default Extension="png" ContentType="image/png"/>
    ${overrides}
  </Types>`
}

function relationships(name, targets) {
  const items = targets.map(
    ([type, target], i) => `<Relationship Id="rId${i + 1}" Type="${rel}/${type}" Target="${target}"/>`,
  )
  return [
    name,
    relsType,
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.join('')}</Relationships>`,
  ]
}

function presentation({ cx, cy }, order) {
  // rId1 points to the master. Each slide keeps its relationship when the presentation order changes.
  const ids = order.map((part, i) => `<p:sldId id="${256 + i}" r:id="rId${part + 1}"/>`).join('')
  return `<p:presentation ${ns}>
    <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
    <p:sldIdLst>${ids}</p:sldIdLst>
    <p:sldSz cx="${cx}" cy="${cy}"/>
    <p:notesSz cx="6858000" cy="9144000"/>
    <p:defaultTextStyle><a:lvl1pPr><a:defRPr sz="1800">
      ${fill({ scheme: 'tx1' })}<a:latin typeface="+mn-lt"/>
    </a:defRPr></a:lvl1pPr></p:defaultTextStyle>
  </p:presentation>`
}

const tree = (shapes, background = '') => `<p:cSld>${background}<p:spTree>
  <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
  <p:grpSpPr/>${shapes}
</p:spTree></p:cSld>`

const transform = ([x, y, cx, cy]) => `<a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>`

function fill({ scheme, srgb, lumMod, lumOff }) {
  const tag = srgb ? 'a:srgbClr' : 'a:schemeClr'
  const changes = Object.entries({ lumMod, lumOff })
    .filter(([, value]) => typeof value === 'number')
    .map(([name, value]) => `<a:${name} val="${value}"/>`)
    .join('')
  const end = changes ? `>${changes}</${tag}>` : '/>'
  return `<a:solidFill><${tag} val="${srgb || scheme}"${end}</a:solidFill>`
}

const properties = (tag, { font, size, ...colour }) =>
  `<${tag} sz="${size}">${fill(colour)}<a:latin typeface="${escapeXml(font)}"/></${tag}>`

function shapeStyle({ idx, scheme }) {
  const references = ['lnRef', 'fillRef', 'effectRef'].map(
    name => `<a:${name} idx="0"><a:schemeClr val="tx1"/></a:${name}>`,
  )
  return `<p:style>${references.join('')}<a:fontRef idx="${idx}"><a:schemeClr val="${scheme}"/></a:fontRef></p:style>`
}

const SHAPES = {
  title: { id: 2, name: 'Title', placeholder: '<p:ph type="title"/>' },
  body: { id: 3, name: 'Body', placeholder: '<p:ph type="body" idx="1"/>' },
  label: { id: 5, name: 'Label', placeholder: '' },
}

function textShape(kind, { box, scheme, text, run, paragraph, fontRef } = {}) {
  const { id, name, placeholder } = SHAPES[kind]
  const style = scheme ? `<a:lvl1pPr><a:defRPr>${fill({ scheme })}</a:defRPr></a:lvl1pPr>` : ''
  const runs = text === undefined ? [] : [text].flat()
  const content = runs.map(part => `<a:r>${run ? properties('a:rPr', run) : ''}<a:t>${escapeXml(part)}</a:t></a:r>`)
  return `<p:sp>
    <p:nvSpPr>
      <p:cNvPr id="${id}" name="${name}"/>
      <p:cNvSpPr>${placeholder ? '<a:spLocks noGrp="1"/>' : ''}</p:cNvSpPr>
      <p:nvPr>${placeholder}</p:nvPr>
    </p:nvSpPr>
    <p:spPr>${box ? transform(box) : ''}${placeholder ? '' : '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>'}</p:spPr>
    ${fontRef ? shapeStyle(fontRef) : ''}
    <p:txBody><a:bodyPr/><a:lstStyle>${style}</a:lstStyle><a:p>
      ${paragraph ? `<a:pPr>${properties('a:defRPr', paragraph)}</a:pPr>` : ''}${content.join('')}
    </a:p></p:txBody>
  </p:sp>`
}

function master(titleColor) {
  const title = textShape('title', { box: [838200, 365125, 10515600, 1325563] })
  const body = textShape('body', { box: [838200, 1825625, 10515600, 4351338] })
  return `<p:sldMaster ${ns}>
    ${tree(title + body)}
    <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2"
      accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6"
      hlink="hlink" folHlink="folHlink"/>
    <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
    <p:txStyles>
      <p:titleStyle><a:lvl1pPr><a:defRPr sz="4400">
        ${fill(titleColor)}<a:latin typeface="+mj-lt"/>
      </a:defRPr></a:lvl1pPr></p:titleStyle>
      <p:bodyStyle><a:lvl1pPr><a:defRPr sz="2800">
        ${fill({ scheme: 'tx1' })}<a:latin typeface="+mn-lt"/>
      </a:defRPr></a:lvl1pPr></p:bodyStyle>
      <p:otherStyle><a:lvl1pPr><a:defRPr/></a:lvl1pPr></p:otherStyle>
    </p:txStyles>
  </p:sldMaster>`
}

function layout(layoutTitle) {
  const shapes = textShape('title', layoutTitle ?? {}) + textShape('body')
  return `<p:sldLayout ${ns} type="tx" preserve="1">${tree(shapes)}</p:sldLayout>`
}

function presetShape({ prst, box, fill: colour, line, adj }, id, name) {
  const guide = typeof adj === 'number' ? `<a:gd name="adj" fmla="val ${adj}"/>` : ''
  const outline = line ? `<a:ln w="${line.width}">${fill({ srgb: line.srgb })}</a:ln>` : ''
  return `<p:sp>
    <p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
    <p:spPr>${transform(box)}<a:prstGeom prst="${prst}"><a:avLst>${guide}</a:avLst></a:prstGeom>
      ${fill(colour)}${outline}</p:spPr>
  </p:sp>`
}

function groupShape({ box: [x, y, cx, cy], child, shape }) {
  return `<p:grpSp>
    <p:nvGrpSpPr><p:cNvPr id="20" name="Group 1"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
    <p:grpSpPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/>
      <a:chOff x="${child[0]}" y="${child[1]}"/><a:chExt cx="${child[2]}" cy="${child[3]}"/></a:xfrm></p:grpSpPr>
    ${presetShape(shape, 21, 'Shape in group')}
  </p:grpSp>`
}

function tableFrame({ box: [x, y, cx, cy], cells }) {
  const columns = `<a:gridCol w="${cx / cells.length}"/>`.repeat(cells.length)
  const row = cells.map(
    ({ text, srgb }) => `<a:tc>
      <a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>${escapeXml(text)}</a:t></a:r></a:p></a:txBody>
      <a:tcPr>${fill({ srgb })}</a:tcPr>
    </a:tc>`,
  )
  return `<p:graphicFrame>
    <p:nvGraphicFramePr><p:cNvPr id="30" name="Table 1"/>
      <p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>
    <p:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></p:xfrm>
    <a:graphic><a:graphicData uri="${drawing.replace('/main', '/table')}"><a:tbl><a:tblPr/>
      <a:tblGrid>${columns}</a:tblGrid><a:tr h="${cy}">${row.join('')}</a:tr>
    </a:tbl></a:graphicData></a:graphic>
  </p:graphicFrame>`
}

function slideBackground({ srgb, ref, scheme }) {
  const content = srgb
    ? `<p:bgPr>${fill({ srgb })}<a:effectLst/></p:bgPr>`
    : `<p:bgRef idx="${ref}"><a:schemeClr val="${scheme}"/></p:bgRef>`
  return `<p:bg>${content}</p:bg>`
}

function slide({ title, body, label, picture, shapes: presets = [], group, table, background }) {
  let shapes = title ? textShape('title', title) : ''
  if (body) shapes += textShape('body', body)
  if (label) shapes += textShape('label', label)
  if (picture) {
    shapes += `<p:pic>
      <p:nvPicPr><p:cNvPr id="4" name="Picture"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>
      <p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
      <p:spPr>${transform(picture.box)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
    </p:pic>`
  }
  shapes += presets.map((item, i) => presetShape(item, 10 + i, `Shape ${i + 1}`)).join('')
  if (group) shapes += groupShape(group)
  if (table) shapes += tableFrame(table)
  return `<p:sld ${ns}>${tree(shapes, background ? slideBackground(background) : '')}</p:sld>`
}

function themePart({ name, major, minor, colors }) {
  const scheme = escapeXml(name)
  const colours = Object.keys(syntheticTheme.colors)
    .map(slot => `<a:${slot}><a:srgbClr val="${colors[slot]}"/></a:${slot}>`)
    .join('')
  const fonts = face => `<a:latin typeface="${escapeXml(face)}"/><a:ea typeface=""/><a:cs typeface=""/>`
  const solid = fill({ scheme: 'phClr' })
  const line = `<a:ln w="12700">${solid}<a:prstDash val="solid"/></a:ln>`
  const effect = '<a:effectStyle><a:effectLst/></a:effectStyle>'
  return `<a:theme xmlns:a="${drawing}" name="${scheme}"><a:themeElements>
    <a:clrScheme name="${scheme}">${colours}</a:clrScheme>
    <a:fontScheme name="${scheme}">
      <a:majorFont>${fonts(major)}</a:majorFont>
      <a:minorFont>${fonts(minor)}</a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="${scheme}">
      <a:fillStyleLst>${solid.repeat(3)}</a:fillStyleLst>
      <a:lnStyleLst>${line.repeat(3)}</a:lnStyleLst>
      <a:effectStyleLst>${effect.repeat(3)}</a:effectStyleLst>
      <a:bgFillStyleLst>${solid.repeat(3)}</a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements></a:theme>`
}

/**
 * Boxes are [x, y, cx, cy] in EMU. A title can set a box and a run with font, size in 1/100 pt and srgb.
 * masterTitleColor takes either scheme or srgb, and an optional lumMod. layoutTitle sets a box and a scheme.
 * A text is a string, or an array with one item for each run. All runs have the same properties.
 * A label is a shape that is not a placeholder. A title, a body and a label can also set the default run properties of
 * their paragraph, in the form of a run, and a fontRef with idx (major, minor or none) and scheme.
 * With absolute, the relationship targets of ppt/ start at the package root.
 * A slide can also have these items, in this order after the picture:
 * - shapes, a list of preset shapes with prst, box, fill, an optional line (width in EMU, srgb) and an optional adj.
 * - group, with its box, the box of its child space, and one shape.
 * - table, with its box and one row of cells with text and srgb.
 * A background takes srgb, or ref and scheme for a fill of the theme. A fill takes lumMod and lumOff in 1/1000 percent.
 * Each slide contains only the supplied items. The order lists one-based slide part numbers.
 */
export async function syntheticPptx({
  theme = syntheticTheme,
  size = { cx: 12192000, cy: 6858000 },
  masterTitleColor = { scheme: 'tx2' },
  layoutTitle = null,
  slides,
  order = null,
  absolute = false,
}) {
  const numbers = slides.map((_, i) => i + 1)
  const parts = [
    relationships('_rels/.rels', [['officeDocument', 'ppt/presentation.xml']]),
    ['ppt/presentation.xml', presentationType('presentation.main'), presentation(size, order ?? numbers)],
    relationships('ppt/_rels/presentation.xml.rels', [
      ['slideMaster', 'slideMasters/slideMaster1.xml'],
      ...numbers.map(n => ['slide', `slides/slide${n}.xml`]),
      ['theme', 'theme/theme1.xml'],
    ]),
    ['ppt/slideMasters/slideMaster1.xml', presentationType('slideMaster'), master(masterTitleColor)],
    relationships('ppt/slideMasters/_rels/slideMaster1.xml.rels', [
      ['slideLayout', '../slideLayouts/slideLayout1.xml'],
      ['theme', '../theme/theme1.xml'],
    ]),
    ['ppt/slideLayouts/slideLayout1.xml', presentationType('slideLayout'), layout(layoutTitle)],
    relationships('ppt/slideLayouts/_rels/slideLayout1.xml.rels', [
      ['slideMaster', '../slideMasters/slideMaster1.xml'],
    ]),
  ]
  for (const n of numbers) parts.push([`ppt/slides/slide${n}.xml`, presentationType('slide'), slide(slides[n - 1])])
  for (const n of numbers) {
    const targets = [['slideLayout', '../slideLayouts/slideLayout1.xml']]
    if (slides[n - 1].picture) targets.push(['image', `../media/image${n}.png`])
    parts.push(relationships(`ppt/slides/_rels/slide${n}.xml.rels`, targets))
  }
  for (const n of numbers) {
    if (!slides[n - 1].picture) continue
    const png = encodePng({ width: 4, height: 4, data: Buffer.alloc(64, 120) })
    parts.push([`ppt/media/image${n}.png`, 'image/png', png])
  }
  parts.push(['ppt/theme/theme1.xml', 'application/vnd.openxmlformats-officedocument.theme+xml', themePart(theme)])

  if (absolute) {
    for (const part of parts.filter(([name]) => name.startsWith('ppt/') && name.endsWith('.rels'))) {
      const folder = `/${part[0].split('_rels/')[0]}`
      part[2] = part[2].replace(/Target="([^"]+)"/g, (_, target) => `Target="${posix.join(folder, target)}"`)
    }
  }

  const writer = new ZipWriter(new Uint8ArrayWriter())
  const xml = text => new TextReader(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${text}`)
  await writer.add('[Content_Types].xml', xml(contentTypes(parts)))
  for (const [name, , data] of parts) {
    await writer.add(name, typeof data === 'string' ? xml(data) : new Uint8ArrayReader(data))
  }
  return writer.close()
}
