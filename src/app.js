// Puts the pieces together: store, log, WhatsApp, page.
import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createLog, describe, shorten } from './log.js'
import { startServer } from './server.js'
import { openStore, uidOf } from './store.js'

const { PORT, AFTERIMAGE_DIR, NO_OPEN, DEBUG } = process.env
let store, log, whatsapp

const person = jid => ({
  id: uidOf(jid),
  name: store.name(jid),
  face: store.face(uidOf(jid)),
  number: jid.endsWith('@s.whatsapp.net') ? `+${jid.split('@')[0]}` : undefined,
  group: jid.endsWith('@g.us') || undefined
})

/** What the page may know about a message. Raw WhatsApp ids and media keys stay here. */
const view = ({ payload, chat, sender, ...row }) => ({ ...row, chat: person(chat), sender: person(sender) })

const snapshot = () => ({
  state: whatsapp?.state() ?? { phase: 'starting' },
  messages: store.all().map(view),
  logs: store.logs(),
  about: { node: process.versions.node, system: `${process.platform} ${process.arch}`, folder: shorten(store.dir), startedAt }
})

const removeAll = rows => {
  for (const { uid } of rows) store.remove(uid)
  const left = store.chats()
  for (const { chat } of rows) if (!left.includes(chat)) store.setFace(chat)
  server.emit('snapshot', snapshot())
}

const startedAt = Date.now()
const server = await startServer({
  port: Number(PORT) || 4870,
  dir: fileURLToPath(new URL('../public', import.meta.url)),
  onError: error => log.error('The page asked for something that failed', describe(error)),
  api: {
    snapshot,
    media(uid) {
      const row = store.get(uid)
      return row?.status === 'saved' ? { file: store.mediaPath(uid), type: row.mime } : undefined
    },
    face: id => store.facePath(id),
    onWatch: () => whatsapp?.state().phase === 'expired' && whatsapp.renew(),
    actions: {
      renew: () => whatsapp.renew(),
      app: ({ business }) => whatsapp.choose(business === true),
      unlink: () => whatsapp.unlink(),
      retry: ({ uid }) => whatsapp.retry(uid),
      copies: ({ on }) => whatsapp.setCopies(on === true),
      seen({ uid }) {
        if (store.get(uid)?.status === 'saved') server.emit('message', view(store.save(uid, { seen: 1 })))
      },
      delete: ({ uid }) => removeAll(store.all().filter(row => row.uid === uid)),
      deleteChat: ({ chat }) => removeAll(store.all().filter(row => uidOf(row.chat) === chat)),
      deleteAll: () => removeAll(store.all()),
      clearLogs() {
        store.clearLogs()
        server.emit('snapshot', snapshot())
      }
    }
  }
})

if (server.running) {
  console.log(`Afterimage is already running at ${server.url}`)
  openPage()
} else {
  await run()
}

async function run() {
  store = openStore(resolve(AFTERIMAGE_DIR || join(homedir(), '.afterimage')))
  log = createLog(store, server.emit, { verbose: Boolean(DEBUG) })

  let stopping = false
  const quit = async code => {
    if (stopping) return
    stopping = true
    await whatsapp?.stop().catch(() => {})
    server.close()
    store.close()
    process.exit(code)
  }
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => quit(0))
  process.on('unhandledRejection', error => log.error('Unexpected error', describe(error)))
  process.on('uncaughtException', error => {
    log.error('Afterimage stopped after an unexpected error', describe(error))
    quit(1)
  })

  console.log(`\n  Afterimage  ${server.url}\n  Your files  ${store.dir}\n  Stop        Ctrl+C\n`)
  openPage()

  // Baileys is the slow import. The page is already up while it loads.
  const { createWhatsApp } = await import('./whatsapp.js')
  let changeTimer
  whatsapp = createWhatsApp({
    store,
    log,
    onState: state => server.emit('state', state),
    onMessage: uid => server.emit('message', view(store.get(uid))),
    onChange() {
      clearTimeout(changeTimer)
      changeTimer = setTimeout(() => server.emit('snapshot', snapshot()), 400)
    },
    isWatched: () => server.watchers() > 0
  })
  await whatsapp.start()
}

function openPage() {
  if (NO_OPEN) return
  const [command, ...args] = {
    win32: ['rundll32', 'url.dll,FileProtocolHandler', server.url],
    darwin: ['open', server.url]
  }[process.platform] ?? ['xdg-open', server.url]
  spawn(command, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref()
}
