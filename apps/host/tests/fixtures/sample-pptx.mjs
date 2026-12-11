// Builds a small sample PPTX of 12192000 x 6858000 EMU for the brand file tests. Each picture is
// [image, x, y, cx, cy] in EMU, where image is 'logo' or 'other'. Each slide has one line of text.
// masterShapes has the shapes of the master, and item i of slideShapes has the shapes of slide i + 1. A shape is
// [prst, x, y, cx, cy, fill, run] in EMU: fill is 6 hex digits or null, and run is { text, font, size, color } with
// size in hundredths of a point, or absent. A run can have align ('l', 'ctr' or 'r'). Item i of backgrounds is 6 hex
// digits or null, and gives the solid background of slide i + 1.
import { TextReader, Uint8ArrayReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js'

const NS =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"'

const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const media = { logo: 'media/image1.png', other: 'media/image2.png' }

const rels = items =>
  `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items
    .map(([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`)
    .join('')}</Relationships>`

const picture = (index, [, x, y, cx, cy]) =>
  `<p:pic><p:nvPicPr><p:cNvPr id="${10 + index}" name="Picture ${index}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdP${index}"/></p:blipFill><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm></p:spPr></p:pic>`

const shape = (index, [prst, x, y, cx, cy, fill, run]) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${100 + index}" name="Shape ${index}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom>${
    fill === null ? '' : `<a:solidFill><a:srgbClr val="${fill}"/></a:solidFill>`
  }</p:spPr>${
    run
      ? `<p:txBody><a:bodyPr/><a:p>${run.align ? `<a:pPr algn="${run.align}"/>` : ''}<a:r><a:rPr sz="${run.size}"><a:solidFill><a:srgbClr val="${run.color}"/></a:solidFill><a:latin typeface="${run.font}"/></a:rPr><a:t>${run.text}</a:t></a:r></a:p></p:txBody>`
      : ''
  }</p:sp>`

const tree = (body, background = null) =>
  `<p:cSld>${
    background === null
      ? ''
      : `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${background}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>`
  }<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${body}</p:spTree></p:cSld>`

const pictureRels = list => rels(list.map(([image], index) => [`rIdP${index}`, 'image', `../${media[image]}`]))

export async function samplePptx({
  logo,
  other,
  master = [],
  slides = [[]],
  masterShapes = [],
  slideShapes = [],
  backgrounds = [],
}) {
  const files = {
    '[Content_Types].xml':
      '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="png" ContentType="image/png"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/></Types>',
    'ppt/presentation.xml': `<?xml version="1.0"?><p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdM"/></p:sldMasterIdLst><p:sldIdLst>${slides
      .map((_, index) => `<p:sldId id="${256 + index}" r:id="rIdS${index + 1}"/>`)
      .join('')}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': rels([
      ['rIdM', 'slideMaster', 'slideMasters/slideMaster1.xml'],
      ...slides.map((_, index) => [`rIdS${index + 1}`, 'slide', `slides/slide${index + 1}.xml`]),
    ]),
    'ppt/slideMasters/slideMaster1.xml': `<?xml version="1.0"?><p:sldMaster ${NS}>${tree(master.map((item, index) => picture(index, item)).join('') + masterShapes.map((item, index) => shape(index, item)).join(''))}</p:sldMaster>`,
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': pictureRels(master),
  }
  for (const [index, list] of slides.entries()) {
    const text = `<p:sp><p:txBody><a:p><a:r><a:t>Brand slide ${index + 1}</a:t></a:r></a:p></p:txBody></p:sp>`
    files[`ppt/slides/slide${index + 1}.xml`] =
      `<?xml version="1.0"?><p:sld ${NS}>${tree(text + list.map((item, at) => picture(at, item)).join('') + (slideShapes[index] ?? []).map((item, at) => shape(at, item)).join(''), backgrounds[index] ?? null)}</p:sld>`
    files[`ppt/slides/_rels/slide${index + 1}.xml.rels`] = pictureRels(list)
  }
  const writer = new ZipWriter(new Uint8ArrayWriter())
  for (const [name, text] of Object.entries(files)) await writer.add(name, new TextReader(text))
  await writer.add(`ppt/${media.logo}`, new Uint8ArrayReader(logo))
  await writer.add(`ppt/${media.other}`, new Uint8ArrayReader(other))
  return writer.close()
}
