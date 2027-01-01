import assert from 'node:assert/strict'
import test from 'node:test'
import * as files from '../lib/types/tools/index.js'
import { readFile } from 'node:fs/promises'
import { attachmentZip, noisyAttachmentPng } from './fixtures/attachment-fixtures.mjs'
import { pdfFile } from './fixtures/guideline-files.mjs'

test('preparation preserves UTF-8 source lines without interpreting Markdown', async () => {
  assert.equal(typeof files.AttachmentParser, 'function')
  const parser = new files.AttachmentParser()
  try {
    const result = await parser.parse({
      name: 'notes.md',
      bytes: Buffer.from('# Tiếng Việt 😀\n<script>ignore</script>'),
      signal: new AbortController().signal,
    })
    assert.equal(result.mediaType, 'text/markdown')
    assert.equal(result.completeness, 'complete')
    assert.equal(result.parts[0].text, '# Tiếng Việt 😀\n<script>ignore</script>')
    assert.deepEqual(result.parts[0].location, { kind: 'lines', start: 1, end: 2 })
    assert.ok(result.parserVersion)
  } finally {
    await parser.close()
  }
})

test('ZIP preparation keeps entry locations and rejects corrupted archives without exposing parser errors', async () => {
  const parser = new files.AttachmentParser()
  const parse = async name =>
    parser.parse({
      name,
      bytes: await readFile(new URL(`./fixtures/attachments/${name}`, import.meta.url)),
      signal: new AbortController().signal,
    })
  try {
    const result = await parse('safe.zip')
    assert.equal(result.mediaType, 'application/zip')
    assert.equal(result.parts[0].location.entry, 'notes.txt')
    assert.match(result.parts[0].text, /Tiếng Việt/)
    await assert.rejects(parse('bad-crc.zip'), { code: 'ATTACHMENT_UNREADABLE' })
  } finally {
    await parser.close()
  }
})

/** A PDF page with the text operators of `shown`. Font F1 is Helvetica. Font F2 gives `A` as ử and `B` as ụ. */
function twoFontPdf(shown) {
  const stream = (entries, data) => `<< ${entries} /Length ${data.length} >>\nstream\n${data}\nendstream`
  const letters = [
    '/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /Letters def /CMapType 2 def',
    '1 begincodespacerange <00> <FF> endcodespacerange 2 beginbfchar <41> <1EED> <42> <1EE5> endbfchar',
    'endcmap CMapName currentdict /CMap defineresource pop end end',
  ]
  return pdfFile([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>',
    stream('', `BT ${shown} ET`),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /ToUnicode 7 0 R >>',
    stream('', letters.join('\n')),
  ])
}

async function partTexts(name, bytes) {
  const parser = new files.AttachmentParser()
  try {
    const { parts } = await parser.parse({ name, bytes, signal: new AbortController().signal })
    return parts.map(part => part.text.trim())
  } finally {
    await parser.close()
  }
}

test('PDF preparation keeps a word whole when its letters come from two fonts', async () => {
  const [f1, f2] = ['/F1 20 Tf', '/F2 20 Tf']
  const word = `${f1} 40 700 Td (S) Tj ${f2} (A) Tj ${f1} ( d) Tj ${f2} (B) Tj ${f1} (ng logo) Tj`
  assert.deepEqual(await partTexts('guide.pdf', twoFontPdf(word)), ['Sử dụng logo'])
})

test('PDF preparation keeps two columns of one line apart', async () => {
  const columns = '/F1 20 Tf 40 700 Td (#112233) Tj /F2 20 Tf 200 0 Td (#445566) Tj'
  assert.deepEqual(await partTexts('guide.pdf', twoFontPdf(columns)), ['#112233 #445566'])
})

const officeTypes = (part, type) =>
  `<Types><Override PartName="${part}" ContentType="application/vnd.openxmlformats-officedocument.${type}.main+xml"/></Types>`

const officeFile = entries => attachmentZip(Object.entries(entries).map(([name, bytes]) => ({ name, bytes })))

test('DOCX preparation keeps a line break and a tab between two texts, and a tab stop is no text', async () => {
  const guide = officeFile({
    '[Content_Types].xml': officeTypes('/word/document.xml', 'wordprocessingml.document'),
    'word/document.xml': `<w:document xmlns:w="w"><w:body>
      <w:p><w:r><w:t>Primary: #112233</w:t></w:r><w:r><w:br/><w:t>Secondary: #445566</w:t></w:r></w:p>
      <w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs></w:pPr><w:r><w:t>Title</w:t><w:tab/><w:t>40 px</w:t></w:r></w:p>
    </w:body></w:document>`,
  })
  assert.deepEqual(await partTexts('guide.docx', guide), ['Primary: #112233\nSecondary: #445566\nTitle\t40 px'])
})

test('PPTX preparation keeps a line break between two texts', async () => {
  const guide = officeFile({
    '[Content_Types].xml': officeTypes('/ppt/presentation.xml', 'presentationml.presentation'),
    'ppt/presentation.xml':
      '<p:presentation xmlns:p="p" xmlns:r="r"><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>',
    'ppt/_rels/presentation.xml.rels':
      '<Relationships><Relationship Id="rId1" Type="http://x/slide" Target="slides/slide1.xml"/></Relationships>',
    'ppt/slides/slide1.xml':
      '<p:sld xmlns:p="p" xmlns:a="a"><a:p><a:r><a:t>Primary: #112233</a:t></a:r><a:br/><a:r><a:t>Secondary: #445566</a:t></a:r></a:p></p:sld>',
  })
  assert.deepEqual(await partTexts('guide.pptx', guide), ['Primary: #112233\nSecondary: #445566'])
})

test('PDF preparation attributes text to real pages and refuses image-only material without claiming OCR', async () => {
  const parser = new files.AttachmentParser()
  const parse = async name =>
    parser.parse({
      name,
      bytes: await readFile(new URL(`./fixtures/attachments/${name}`, import.meta.url)),
      signal: new AbortController().signal,
    })
  try {
    const result = await parse('plain.pdf')
    assert.equal(result.parts[1].location.page, 2)
    assert.match(result.parts[1].text, /Page 2 evidence/)
    assert.equal(result.completeness, 'partial')
    assert.ok(result.omitted.some(item => item.code === 'VISUAL_CONTENT_NOT_EXTRACTED'))
    await assert.rejects(parse('scan.pdf'), { code: 'ATTACHMENT_UNREADABLE' })
  } finally {
    await parser.close()
  }
})

test('Office preparation reads generated table text and follows presentation slide relationships', async () => {
  const parser = new files.AttachmentParser()
  const parse = async name =>
    parser.parse({
      name,
      bytes: await readFile(new URL(`./fixtures/attachments/${name}`, import.meta.url)),
      signal: new AbortController().signal,
    })
  try {
    const word = await parse('generated.docx')
    assert.match(word.parts[0].text, /Tiếng Việt & test\nCell A\nCell B/)
    assert.equal(word.parts[0].location.part, 'word/document.xml')
    const slides = await parse('generated.pptx')
    assert.equal(slides.parts[0].location.slide, 1)
    assert.equal(slides.parts[1].location.slide, 2)
    assert.match(slides.parts[1].text, /Slide two/)
    assert.equal(slides.completeness, 'partial')
  } finally {
    await parser.close()
  }
})

test('image preparation returns bounded typed pixels and refuses truncated or renamed image bytes', async () => {
  const parser = new files.AttachmentParser()
  const bytes = await readFile(new URL('./fixtures/attachments/sample.png', import.meta.url))
  try {
    const result = await parser.parse({ name: 'image.png', bytes, signal: new AbortController().signal })
    const part = result.parts[0]
    assert.equal(part.type, 'image')
    assert.equal(part.mimeType, 'image/png')
    assert.equal(part.width, 1600)
    assert.equal(part.height, 900)
    assert.equal(Buffer.from(part.data, 'base64').readUInt32BE(16), 1600)
    await assert.rejects(parser.parse({ name: 'image.jpg', bytes, signal: new AbortController().signal }), {
      code: 'ATTACHMENT_UNREADABLE',
    })
    await assert.rejects(
      parser.parse({ name: 'image.png', bytes: bytes.subarray(0, 60), signal: new AbortController().signal }),
      { code: 'ATTACHMENT_UNREADABLE' },
    )
    const detailed = await parser.parse({
      name: 'noise.png',
      bytes: noisyAttachmentPng(),
      signal: new AbortController().signal,
    })
    assert.ok(Buffer.from(detailed.parts[0].data, 'base64').length <= 256 * 1024)
    assert.ok(detailed.parts[0].width < 1024)
    assert.ok(detailed.omitted.some(item => item.code === 'IMAGE_RESIZED'))
  } finally {
    await parser.close()
  }
})

test('preparation enforces shared archive budgets, rejects dangerous entries and reports omitted nested archives', async () => {
  const parser = new files.AttachmentParser()
  const parse = bytes => parser.parse({ name: 'sources.zip', bytes, signal: new AbortController().signal })
  try {
    const nested = attachmentZip([
      { name: 'notes.txt', bytes: 'usable source' },
      { name: 'inner.zip', bytes: 'not read recursively' },
    ])
    const result = await parse(nested)
    assert.equal(result.completeness, 'partial')
    assert.deepEqual(result.omitted, [{ code: 'NESTED_ZIP_NOT_READ', entry: 'inner.zip' }])
    for (const entries of [
      [{ name: '../escape.txt', bytes: 'escape' }],
      [{ name: 'link.txt', bytes: 'outside.txt', attributes: 0xa1ff << 16 }],
      [
        { name: 'same.txt', bytes: 'a' },
        { name: 'SAME.txt', bytes: 'b' },
      ],
    ])
      await assert.rejects(parse(attachmentZip(entries)), { code: 'ATTACHMENT_UNREADABLE' })
    await assert.rejects(
      parse(
        attachmentZip([
          { name: 'notes.txt', bytes: 'valid' },
          { name: 'unsafe.docx', bytes: attachmentZip([{ name: '../outside.txt', bytes: 'unsafe container' }]) },
        ]),
      ),
      { code: 'ATTACHMENT_UNREADABLE' },
    )
    const many = await parse(attachmentZip(Array.from({ length: 250 }, (_, i) => ({ name: `${i}.txt`, bytes: 'x' }))))
    assert.ok(many.parts.length > 0)
    await assert.rejects(
      parse(attachmentZip(Array.from({ length: 1001 }, (_, i) => ({ name: `${i}.txt`, bytes: 'x' })))),
      { code: 'PARSING_LIMIT_EXCEEDED' },
    )
    await assert.rejects(parse(attachmentZip([{ name: 'large.txt', bytes: Buffer.alloc(16 * 1024 * 1024 + 1, 65) }])), {
      code: 'PARSING_LIMIT_EXCEEDED',
    })
    await assert.rejects(
      parse(
        attachmentZip(
          Array.from({ length: 5 }, (_, i) => ({ name: `${i}.txt`, bytes: Buffer.alloc(14 * 1024 * 1024, 65) })),
        ),
      ),
      { code: 'PARSING_LIMIT_EXCEEDED' },
    )
  } finally {
    await parser.close()
  }
})

test('Office XML refuses DTD and slide numbers follow presentation order instead of filename order', async () => {
  const parser = new files.AttachmentParser()
  const parse = (name, bytes) => parser.parse({ name, bytes, signal: new AbortController().signal })
  const types = kind =>
    `<Types><Override ContentType="application/vnd.openxmlformats-officedocument.${kind}.main+xml"/></Types>`
  try {
    await assert.rejects(
      parse(
        'bad.docx',
        attachmentZip([
          { name: '[Content_Types].xml', bytes: types('wordprocessingml.document') },
          {
            name: 'word/document.xml',
            bytes:
              '<!DOCTYPE x [<!ENTITY external SYSTEM "file:///not-read">]><w:document><w:p><w:r><w:t>&external;</w:t></w:r></w:p></w:document>',
          },
        ]),
      ),
      { code: 'ATTACHMENT_UNREADABLE' },
    )
    const slide = text => `<p:sld><a:p><a:r><a:t>${text}</a:t></a:r></a:p></p:sld>`
    const result = await parse(
      'order.pptx',
      attachmentZip([
        { name: '[Content_Types].xml', bytes: types('presentationml.presentation') },
        {
          name: 'ppt/presentation.xml',
          bytes:
            '<p:presentation><p:sldIdLst><p:sldId r:id="second"/><p:sldId r:id="first"/></p:sldIdLst></p:presentation>',
        },
        {
          name: 'ppt/_rels/presentation.xml.rels',
          bytes:
            '<Relationships><Relationship Id="first" Type="http://fixture/slide" Target="slides/slide1.xml"/><Relationship Id="second" Type="http://fixture/slide" Target="slides/slide2.xml"/></Relationships>',
        },
        { name: 'ppt/slides/slide1.xml', bytes: slide('Filename one, actual second') },
        { name: 'ppt/slides/slide2.xml', bytes: slide('Filename two, actual first') },
      ]),
    )
    assert.equal(result.parts[0].text, 'Filename two, actual first')
    assert.equal(result.parts[0].location.slide, 1)
  } finally {
    await parser.close()
  }
})

test('text truncation is explicit, keeps valid Unicode and queued preparation can be cancelled and closed', async () => {
  const parser = new files.AttachmentParser()
  const bytes = Buffer.from('a'.repeat(2 * 1024 * 1024 - 1) + '😀 tail')
  const result = await parser.parse({ name: 'large.txt', bytes, signal: new AbortController().signal })
  assert.equal(result.completeness, 'partial')
  assert.equal(result.parts[0].text.endsWith('a'), true)
  assert.equal(result.parts[0].text.includes('\ufffd'), false)
  assert.ok(result.omitted.some(item => item.code === 'TEXT_LIMIT'))
  await assert.rejects(
    parser.parse({
      name: 'large.txt',
      bytes: Buffer.alloc(20 * 1024 * 1024 + 1),
      signal: new AbortController().signal,
    }),
    { code: 'ATTACHMENT_TOO_LARGE' },
  )
  const abort = new AbortController()
  const pending = Array.from({ length: 6 }, () => parser.parse({ name: 'work.txt', bytes, signal: abort.signal }))
  const all = Promise.allSettled(pending)
  abort.abort()
  await parser.close()
  assert.ok((await all).every(item => item.status === 'rejected'))
  await assert.rejects(parser.parse({ name: 'closed.txt', bytes, signal: new AbortController().signal }), {
    code: 'PARSER_CLOSED',
  })
})

test('page and pixel budgets reject excess input, encrypted documents remain unreadable and JPEG stays typed', async () => {
  const parser = new files.AttachmentParser()
  const parse = async name =>
    parser.parse({
      name,
      bytes: await readFile(new URL(`./fixtures/attachments/${name}`, import.meta.url)),
      signal: new AbortController().signal,
    })
  try {
    for (const name of ['over-pages.pdf', 'over-pixels.png'])
      await assert.rejects(parse(name), { code: 'PARSING_LIMIT_EXCEEDED' })
    for (const name of ['encrypted.pdf', 'strict-encrypted.zip'])
      await assert.rejects(parse(name), { code: 'ATTACHMENT_UNREADABLE' })
    const jpeg = await parse('sample.jpg')
    assert.equal(jpeg.mediaType, 'image/jpeg')
    assert.equal(jpeg.parts[0].mimeType, 'image/png')
    assert.equal(jpeg.parts[0].width, 1600)
  } finally {
    await parser.close()
  }
})
