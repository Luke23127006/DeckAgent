import { crc32, deflateSync, inflateSync } from 'node:zlib'

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

const CHANNELS = { 2: 3, 6: 4 }

const paeth = (left, up, upLeft) => {
  const estimate = left + up - upLeft
  const toLeft = Math.abs(estimate - left)
  const toUp = Math.abs(estimate - up)
  const toUpLeft = Math.abs(estimate - upLeft)
  if (toLeft <= toUp && toLeft <= toUpLeft) return left
  return toUp <= toUpLeft ? up : upLeft
}

/**
 * Decodes a PNG of 8-bit RGB or RGBA without interlace, which is the form that Chrome screenshots use. Returns
 * { width, height, data } with four bytes for each pixel. Other forms throw an error.
 */
export function decodePng(bytes) {
  if (!bytes.subarray(0, 8).equals(SIGNATURE)) throw new Error('The data is not a PNG')
  let width, height, channels
  const parts = []
  for (let offset = 8; offset < bytes.length; ) {
    const length = bytes.readUInt32BE(offset)
    const type = bytes.toString('latin1', offset + 4, offset + 8)
    const body = bytes.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR') {
      width = body.readUInt32BE(0)
      height = body.readUInt32BE(4)
      channels = CHANNELS[body[9]]
      if (body[8] !== 8 || !channels || body[12] !== 0)
        throw new Error('Only 8-bit RGB or RGBA PNG without interlace is supported')
    } else if (type === 'IDAT') parts.push(body)
    else if (type === 'IEND') break
    offset += 12 + length
  }
  if (!width || !height) throw new Error('The PNG has no IHDR chunk')
  const raw = inflateSync(Buffer.concat(parts))
  const stride = width * channels
  const rows = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    const source = y * (stride + 1) + 1
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? rows[y * stride + x - channels] : 0
      const up = y > 0 ? rows[(y - 1) * stride + x] : 0
      const upLeft = y > 0 && x >= channels ? rows[(y - 1) * stride + x - channels] : 0
      const value = raw[source + x]
      let predicted
      if (filter === 0) predicted = 0
      else if (filter === 1) predicted = left
      else if (filter === 2) predicted = up
      else if (filter === 3) predicted = (left + up) >> 1
      else if (filter === 4) predicted = paeth(left, up, upLeft)
      else throw new Error(`Unknown PNG filter ${filter}`)
      rows[y * stride + x] = (value + predicted) & 0xff
    }
  }
  if (channels === 4) return { width, height, data: rows }
  const data = Buffer.alloc(width * height * 4)
  for (let pixel = 0; pixel < width * height; pixel++) {
    rows.copy(data, pixel * 4, pixel * 3, pixel * 3 + 3)
    data[pixel * 4 + 3] = 255
  }
  return { width, height, data }
}

const chunk = (type, body) => {
  const head = Buffer.alloc(8)
  head.writeUInt32BE(body.length, 0)
  head.write(type, 4, 'latin1')
  const tail = Buffer.alloc(4)
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0)
  return Buffer.concat([head, body, tail])
}

/** Encodes { width, height, data } with four bytes for each pixel as an 8-bit RGBA PNG, with no filter on each row. */
export function encodePng({ width, height, data }) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 6
  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y++) data.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/**
 * Compares two decoded images. A pixel is different when one of its four channels differs by more than `tolerance`.
 * The result image shows the expected image faded, with each different pixel in solid red.
 */
export function comparePixels(expected, actual, { tolerance }) {
  if (expected.width !== actual.width || expected.height !== actual.height)
    return { sameSize: false, different: expected.width * expected.height, image: undefined }
  const image = { width: expected.width, height: expected.height, data: Buffer.alloc(expected.data.length) }
  let different = 0
  for (let index = 0; index < expected.data.length; index += 4) {
    let changed = false
    for (let channel = 0; channel < 4; channel++)
      if (Math.abs(expected.data[index + channel] - actual.data[index + channel]) > tolerance) changed = true
    if (changed) {
      different++
      image.data.set([255, 0, 0, 255], index)
    } else {
      const gray = (expected.data[index] + expected.data[index + 1] + expected.data[index + 2]) / 3
      const faded = Math.round(255 - (255 - gray) * 0.25)
      image.data.set([faded, faded, faded, 255], index)
    }
  }
  return { sameSize: true, different, image }
}
