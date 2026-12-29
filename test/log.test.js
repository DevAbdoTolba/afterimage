import assert from 'node:assert/strict'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createLog } from '../src/log.js'

const written = []
const store = { addLog: (level, event, detail) => { written.push({ level, event, detail }); return written.at(-1) } }

test('keeps phone numbers and the name of the home folder out of the log', context => {
  context.mock.method(console, 'log', () => {})
  const log = createLog(store, () => {})
  log.info('Hello +201001112233', { path: join(homedir(), '.afterimage', 'media'), from: { jid: '201001112233@s.whatsapp.net' } })
  assert.deepEqual(written.pop(), {
    level: 'info', event: 'Hello …233', detail: { path: join('~', '.afterimage', 'media'), from: { jid: '…233@s.whatsapp.net' } }
  })
})

test('lets nothing but the sentence and the error through from Baileys', context => {
  context.mock.method(console, 'error', () => {})
  const { library } = createLog(store, () => {})
  library.info({ keys: 'secret' }, 'quiet')
  assert.equal(written.length, 0)
  library.error({ keys: 'secret', err: Object.assign(new Error('It broke'), { code: 42 }) }, 'Something failed')
  assert.deepEqual(written.pop(), { level: 'error', event: 'Something failed', detail: { from: 'baileys', message: 'It broke', code: 42 } })
})
