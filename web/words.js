// Everything the page says about a message, a person, a time or a size.

const KIND = { photo: 'Photo', video: 'Video', voice: 'Voice note' }
export const labelOf = message => KIND[message.kind] ?? 'Message'
export const nameOf = person => person.name || person.number || (person.group ? 'Group' : 'Unknown number')
export const idOf = message => message.uid.slice(0, 6)

const format = options => { const it = new Intl.DateTimeFormat(undefined, options); return at => it.format(at) }
export const clock = format({ hour: 'numeric', minute: '2-digit' })
export const exact = format({ hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
const longDay = format({ weekday: 'long', day: 'numeric', month: 'long' })
const shortDay = format({ day: 'numeric', month: 'short' })
const daysAgo = at => Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5)
export const dayOf = at => ['Today', 'Yesterday'][daysAgo(at)] ?? longDay(at)
export const when = at => (daysAgo(at) === 0 ? clock : shortDay)(at)
export const lengthOf = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

export const sizeOf = list => {
  const size = list.reduce((sum, message) => sum + (message.size ?? 0), 0)
  return size < 1e6 ? `${Math.max(1, Math.round(size / 1e3))} KB` : `${(size / 1e6).toFixed(1)} MB`
}

/** "2 photos, 1 voice note" */
export function summary(list) {
  const counts = Object.entries(KIND).map(([kind, word]) => [list.filter(message => message.kind === kind).length, word.toLowerCase()])
  const words = counts.filter(([count]) => count).map(([count, word]) => `${count} ${word}${count === 1 ? '' : 's'}`)
  return words.join(', ') || (list.length === 1 ? '1 message' : `${list.length} messages`)
}

export function initials({ name, number, group }) {
  const words = (name ?? '').match(/[\p{L}\p{N}]+/gu) ?? []
  if (!words.length) return group ? 'G' : (number ?? '?').slice(-2)
  const letters = words.slice(0, 2).map(word => [...word][0])
  // Two Arabic letters would join into something that reads like a word.
  return /\p{Script=Arabic}/u.test(letters[0]) ? letters[0] : letters.join('').toUpperCase()
}

export const STATUS = {
  online: 'Connected', linking: 'Linking', starting: 'Starting', offline: 'Reconnecting', stopped: 'Disconnected', gone: 'Not running'
}

export const HELP = {
  starting: ['One moment', 'Getting a code from WhatsApp.'],
  qr: ['Scan with your phone', 'Open Linked devices in the app and tap Link a device.'],
  linking: ['Linking', 'Keep WhatsApp open on your phone.'],
  expired: ['This code has expired', 'Get a new one to continue.'],
  offline: ['No connection', 'Trying to reach WhatsApp again.'],
  stopped: ['Disconnected', 'WhatsApp closed the connection.'],
  gone: ['Afterimage is not running', 'Start it again from your terminal.']
}

export const STOPPED = {
  440: 'Another copy of Afterimage is using this account.',
  403: 'WhatsApp refused this account. Check WhatsApp on your phone.',
  405: 'WhatsApp needs a newer version of Afterimage.'
}

export const isNew = message => message.status === 'saved' && !message.seen
export const isProblem = ({ level }) => level === 'warn' || level === 'error'

export function detailOf({ detail }) {
  if (!detail) return ''
  return Object.entries(JSON.parse(detail)).filter(([, value]) => value != null).map(([key, value]) => `${key} ${value}`).join(', ')
}
