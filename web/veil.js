// What a cover shows of the file behind it: a photo or a video as colour without detail, a voice note as its shape.
// Made on this computer, kept only in memory, a few at a time.

const made = new Map()
let working = 0
const waiting = []

async function inTurn(work) {
  if (working === 3) await new Promise(resolve => waiting.push(resolve))
  working++
  try { return await work() } finally { working--; waiting.shift()?.() }
}

export const veilOf = ({ uid, kind }) => {
  if (!made.has(uid)) made.set(uid, inTurn(() => MAKE[kind]?.(`/media/${uid}`)).catch(() => undefined))
  return made.get(uid)
}

const MAKE = {
  none: async () => veil(paint(4, 5, new OffscreenCanvas(4, 5)), 4, 5), // for the rehearsal in Inbox.jsx
  async photo(src) {
    const image = Object.assign(new Image(), { src })
    await image.decode()
    return veil(image, image.naturalWidth, image.naturalHeight)
  },
  async video(src) {
    const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto', src })
    await new Promise((resolve, reject) => Object.assign(video, { onloadeddata: resolve, onerror: reject }))
    const result = veil(video, video.videoWidth, video.videoHeight)
    video.removeAttribute('src')
    video.load()
    return result
  },
  async voice(src) {
    const file = await fetch(src).then(response => response.arrayBuffer())
    const sound = (await new OfflineAudioContext(1, 1, 44100).decodeAudioData(file)).getChannelData(0)
    const step = Math.floor(sound.length / BARS)
    const loud = Array.from({ length: BARS }, (_, bar) => {
      let sum = 0
      for (let i = bar * step; i < (bar + 1) * step; i += 16) sum += Math.abs(sound[i])
      return sum
    })
    const most = Math.max(...loud) || 1
    return { width: 1, height: 1, bars: loud.map(value => Math.max(.08, value / most)) }
  }
}
export const BARS = 40

/** Eight dots across are too few to make anything out, however hard you look. */
function veil(source, width, height) {
  const fit = Math.max(128 / width, 160 / height)
  // Halving first keeps every part of the picture in the average, doubling back up leaves no edges between the dots.
  let canvas = paint(128, 160, source, 64 - width * fit / 2, 80 - height * fit / 2, width * fit, height * fit)
  for (const wide of [64, 32, 16, 8, 16, 32, 64, 128]) canvas = paint(wide, wide * 1.25, canvas)
  return { width, height, image: canvas.toDataURL('image/webp', .8) }
}

function paint(width, height, source, x = 0, y = 0, w = width, h = height) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  canvas.getContext('2d', { willReadFrequently: true }).drawImage(source, x, y, w, h)
  return canvas
}
