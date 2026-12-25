/** A color in CIE Lab with the D65 white: lightness, then the two color axes. */
export type Lab = readonly [number, number, number]

const EPSILON = 216 / 24389
const KAPPA = 24389 / 27

/** The CIE Lab values of an sRGB color `#RRGGBB`. */
export function hexToLab(hex: string): Lab {
  const channel = (at: number) => {
    const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  const [r, g, b] = [channel(1), channel(3), channel(5)]
  const scale = (value: number) => (value > EPSILON ? Math.cbrt(value) : (KAPPA * value + 16) / 116)
  const x = scale((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047)
  const y = scale(0.2126729 * r + 0.7151522 * g + 0.072175 * b)
  const z = scale((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}

const radians = (degrees: number) => (degrees * Math.PI) / 180

/** The hue angle in degrees from 0 to 360. A grey has no hue and gives 0. */
function hue(a: number, b: number) {
  if (a === 0 && b === 0) return 0
  const angle = (Math.atan2(b, a) * 180) / Math.PI
  return angle < 0 ? angle + 360 : angle
}

/** The CIEDE2000 difference of two colors, with the formula of Sharma, Wu and Dalal (2005) and all weights 1. */
export function deltaE00([l1, a1, b1]: Lab, [l2, a2, b2]: Lab): number {
  const mean7 = ((Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2) ** 7
  const g = 0.5 * (1 - Math.sqrt(mean7 / (mean7 + 25 ** 7)))
  const [x1, x2] = [(1 + g) * a1, (1 + g) * a2]
  const [c1, c2] = [Math.hypot(x1, b1), Math.hypot(x2, b2)]
  const [h1, h2] = [hue(x1, b1), hue(x2, b2)]
  const grey = c1 * c2 === 0

  const turn = h2 - h1
  const step = grey ? 0 : turn > 180 ? turn - 360 : turn < -180 ? turn + 360 : turn
  const lightness = l2 - l1
  const chroma = c2 - c1
  const hueShift = 2 * Math.sqrt(c1 * c2) * Math.sin(radians(step / 2))

  const l = (l1 + l2) / 2
  const c = (c1 + c2) / 2
  const sum = h1 + h2
  const h = grey ? sum : Math.abs(h1 - h2) <= 180 ? sum / 2 : sum < 360 ? (sum + 360) / 2 : (sum - 360) / 2

  const t =
    1 -
    0.17 * Math.cos(radians(h - 30)) +
    0.24 * Math.cos(radians(2 * h)) +
    0.32 * Math.cos(radians(3 * h + 6)) -
    0.2 * Math.cos(radians(4 * h - 63))
  const sl = 1 + (0.015 * (l - 50) ** 2) / Math.sqrt(20 + (l - 50) ** 2)
  const sc = 1 + 0.045 * c
  const sh = 1 + 0.015 * c * t
  const rotation =
    -2 * Math.sqrt(c ** 7 / (c ** 7 + 25 ** 7)) * Math.sin(radians(60 * Math.exp(-(((h - 275) / 25) ** 2))))

  return Math.sqrt(
    (lightness / sl) ** 2 + (chroma / sc) ** 2 + (hueShift / sh) ** 2 + rotation * (chroma / sc) * (hueShift / sh),
  )
}
