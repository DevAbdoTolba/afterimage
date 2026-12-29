// One log for people and developers: kept in the store, streamed to the page, printed in the terminal.
import { homedir } from 'node:os'

const LEVELS = { trace: 10, debug: 20, info: 30, warn: 40, error: 50 }
const HOME = homedir()
const MARK = { debug: '·', info: '•', warn: '!', error: '×' }

/** The home folder has the user's own name in it. A report is pasted in public, so it shows `~` instead. */
export const shorten = text => HOME.length > 1 ? String(text).replaceAll(HOME, '~') : String(text)

/** Phone numbers and WhatsApp ids keep only their last three digits. */
export const redact = text => shorten(text).replace(/\+?\d{7,}/g, digits => `…${digits.slice(-3)}`)

const clean = value => {
  if (typeof value === 'string') return redact(value).slice(0, 500)
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clean(item)]))
}

export const describe = error => ({
  message: error?.message ?? String(error),
  code: error?.output?.statusCode ?? error?.code ?? error?.cause?.code
})

export function createLog(store, emit, { verbose = false } = {}) {
  const write = (level, event, detail) => {
    if (level === 'debug' && !verbose) return
    emit('log', store.addLog(level, redact(event), detail && clean(detail)))
    console[level === 'error' ? 'error' : 'log'](`${MARK[level]} ${redact(event)}`)
  }
  const log = Object.fromEntries(Object.keys(MARK).map(level => [level, (event, detail) => write(level, event, detail)]))

  // Baileys logs whole protocol objects, which can hold keys and message text. Only the sentence and the error pass.
  const minimum = LEVELS[verbose ? 'debug' : 'warn']
  const forward = level => (data, message) => {
    if (LEVELS[level] < minimum || /Android browser is experimental/.test(data)) return // a choice, not news
    const error = data?.err ?? data?.error
    write(level, message ?? (typeof data === 'string' ? data : 'Message from Baileys'), {
      from: 'baileys',
      ...(error && describe(error))
    })
  }
  const library = { level: verbose ? 'debug' : 'warn', child: () => library }
  for (const level of Object.keys(LEVELS)) library[level] = forward(level)

  return { ...log, library }
}
