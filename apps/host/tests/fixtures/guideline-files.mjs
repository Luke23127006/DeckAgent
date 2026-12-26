// Builds a brand guideline in memory as a DOCX with one paragraph for each line, or as a PDF page with these lines.
import { TextReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js'

const wordType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'
const wordNamespace = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'

const escapeXml = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

export async function guidelineDocx(lines) {
  const zip = new ZipWriter(new Uint8ArrayWriter())
  const paragraphs = lines.map(line => `<w:p><w:r><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`)
  await zip.add(
    '[Content_Types].xml',
    new TextReader(`<Types><Override PartName="/word/document.xml" ContentType="${wordType}"/></Types>`),
  )
  await zip.add(
    'word/document.xml',
    new TextReader(`<w:document xmlns:w="${wordNamespace}"><w:body>${paragraphs.join('')}</w:body></w:document>`),
  )
  return zip.close()
}

/** The lines have only ASCII characters, because the page uses a standard font without an encoding of its own. */
export function guidelinePdf(lines) {
  const shown = lines.map(line => `(${line.replace(/[()\\]/g, mark => '\\' + mark)}) Tj T*`)
  const stream = `BT /F1 12 Tf 14 TL 40 740 Td ${shown.join(' ')} ET`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let file = '%PDF-1.4\n'
  const offsets = objects.map((object, index) => {
    const offset = file.length
    file += `${index + 1} 0 obj\n${object}\nendobj\n`
    return offset
  })
  const start = file.length
  const table = offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')
  const size = objects.length + 1
  file += `xref\n0 ${size}\n0000000000 65535 f \n${table}`
  return Buffer.from(`${file}trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`, 'latin1')
}
