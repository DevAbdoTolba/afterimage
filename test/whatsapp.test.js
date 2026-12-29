// The capture engine against a stand-in for WhatsApp: real message shapes, no network.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { after, before, mock, test } from 'node:test'
import * as baileys from 'baileys'
import { createLog } from '../src/log.js'
import { openStore, uidOf } from '../src/store.js'

const ME = '201000000000@s.whatsapp.net'
const MONA = '201000000001@s.whatsapp.net'
const MONA_LID = '99887766554433@lid'
const GROUP = '120363000000000001@g.us'

const dir = mkdtempSync(join(tmpdir(), 'afterimage-'))
const store = openStore(dir)
const states = []
const asked = []
const sent = []
let sock
let options
let whatsapp
let face = async () => 'data:image/jpeg;base64,ZmFjZQ=='
let download = async () => Readable.from([Buffer.from('pixels')])
let deliver = async () => {}

before(async () => {
  const { default: _, ...rest } = baileys
  mock.module('baileys', {
    defaultExport: given => (options = given) && (sock = {
      ev: new EventEmitter(),
      user: { id: '201000000000:5@s.whatsapp.net', name: 'Me' },
      connect: async () => {},
      async destroy() { this.ev.emit('connection.update', { connection: 'close' }) },
      signalRepository: { lidMapping: { getPNForLID: async lid => (lid === MONA_LID ? MONA : null) } },
      fetchMessageHistory: async (count, { remoteJid }) => { asked.push(remoteJid) },
      profilePictureUrl: (...args) => face(...args),
      groupMetadata: async id => ({ id, subject: 'Weekend trip' }),
      async sendMessage(jid, content, options) {
        await deliver()
        const upload = async () => ({ mediaUrl: 'https://mmg.whatsapp.net/v/new', directPath: '/v/new' })
        const message = await baileys.generateWAMessage(jid, content, { userJid: this.user.id, upload, logger: given.logger, ...options })
        sent.push(message)
        return message
      }
    }),
    namedExports: { ...rest, downloadMediaMessage: (...args) => download(...args) }
  })
  const { createWhatsApp } = await import('../src/whatsapp.js')
  const log = createLog(store, () => {}, { verbose: false, quiet: true })
  whatsapp = createWhatsApp({ store, log, onState: state => states.push(state), onMessage() {}, onChange() {}, isWatched: () => false })
  await whatsapp.start()
})
after(async () => {
  await whatsapp.stop()
  store.close()
  rmSync(dir, { recursive: true, force: true })
})

const photo = { imageMessage: { mimetype: 'image/jpeg', mediaKey: Buffer.alloc(32, 1), directPath: '/v/x', fileLength: 6, caption: 'hi' } }
const receive = (key, message, extra) => sock.ev.emit('messages.upsert', { type: 'notify', messages: [{ key: { remoteJid: MONA, fromMe: false, ...key }, message, messageTimestamp: 1_760_000_000, pushName: 'Mona', ...extra }] })
const until = async (check, tries = 100) => {
  for (let i = 0; i < tries; i++) {
    if (check()) return
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  assert.fail('Timed out')
}
const row = id => store.get(uidOf(id))

test('introduces itself as the app that is on the phone', async () => {
  const { generateRegistrationNode, initAuthCreds, proto } = baileys
  const { ANDROID, SMB_ANDROID } = proto.ClientPayload.UserAgent.Platform
  const hello = () => generateRegistrationNode(initAuthCreds(), { ...options, version: [2, 3000, 1], countryCode: 'US' })
  const code = async () => {
    sock.ev.emit('connection.update', { qr: 'https://wa.me/settings/linked_devices#ref,noise,identity,secret,9' })
    await until(() => states.at(-1).phase === 'qr')
    return states.at(-1).qr.rows.join()
  }

  assert.equal(hello().userAgent.platform, ANDROID)
  assert.equal(hello().webInfo, null)
  const ordinary = await code()

  const before = sock
  await Promise.all([whatsapp.choose(true), whatsapp.choose(true)])
  assert.notEqual(sock, before, 'a new code needs a new connection')
  assert.equal(states.at(-1).business, true)
  assert.ok(!states.some(({ phase }) => phase === 'offline'), 'changing the app is not a lost connection')
  assert.equal(hello().userAgent.platform, SMB_ANDROID)
  assert.ok(hello().webInfo)
  assert.equal(proto.DeviceProps.decode(hello().devicePairingData.deviceProps).platformType, proto.DeviceProps.PlatformType.ANDROID_PHONE)
  assert.notEqual(await code(), ordinary)

  await whatsapp.choose(false)
  assert.equal(hello().userAgent.platform, ANDROID)
  assert.equal(await code(), ordinary)
})

test('saves a view-once photo as it arrives, without a reply', async () => {
  receive({ id: 'LIVE' }, { viewOnceMessageV2: { message: photo } })
  await until(() => row('LIVE')?.status === 'saved')
  const saved = row('LIVE')
  assert.equal(saved.chat, MONA)
  assert.equal(saved.caption, 'hi')
  assert.equal(saved.at, 1_760_000_000_000)
  const { imageMessage } = baileys.proto.Message.decode(saved.payload)
  assert.ok(imageMessage && !imageMessage.mediaKey && !imageMessage.directPath, 'media keys are thrown away once the file is here')
  assert.equal(readFileSync(store.mediaPath(uidOf('LIVE')), 'utf8'), 'pixels')
  assert.equal(store.name(MONA), 'Mona')
})

test('keeps the profile picture on this computer until it is hidden', async () => {
  const id = uidOf(MONA)
  await until(() => store.face(id))
  assert.equal(readFileSync(store.facePath(id), 'utf8'), 'face')
  assert.equal(store.facePath('../session.db'), undefined)

  face = async () => { throw Object.assign(new Error('not-authorized'), { data: 401 }) }
  sock.ev.emit('contacts.update', [{ id: MONA, imgUrl: 'changed' }])
  await until(() => !store.face(id))
  assert.equal(store.facePath(id), undefined)
})

test('groups an anonymous id under the phone number it belongs to', async () => {
  receive({ id: 'LID', remoteJid: MONA_LID }, { viewOnceMessage: { message: photo } })
  await until(() => row('LID')?.status === 'saved')
  assert.equal(row('LID').chat, MONA)
})

test('saves from groups and keeps who sent it', async () => {
  receive({ id: 'GROUP', remoteJid: GROUP, participant: MONA }, { viewOnceMessageV2: { message: photo } })
  await until(() => row('GROUP')?.status === 'saved' && store.name(GROUP))
  assert.equal(row('GROUP').sender, MONA)
  assert.equal(store.name(GROUP), 'Weekend trip')
})

const recent = Math.floor(Date.now() / 1000) - 3600
const history = (...messages) => sock.ev.emit('messaging-history.set', { chats: [], contacts: [], messages: messages.map(({ id, message, status }) => ({ key: { remoteJid: MONA, id, fromMe: false }, message: { imageMessage: message }, status, messageTimestamp: recent })) })
const { mediaKey, directPath, ...stripped } = { ...photo.imageMessage, viewOnce: true }
const { READ, PLAYED } = baileys.proto.WebMessageInfo.Status

test('asks the phone when a message comes without its media', async () => {
  asked.length = 0
  receive({ id: 'HELD', isViewOnce: true }, undefined, { messageTimestamp: recent })
  receive({ id: 'HELD-2', isViewOnce: true }, undefined, { messageTimestamp: recent })
  await until(() => row('HELD-2')?.status === 'withheld')
  assert.deepEqual(asked, [MONA], 'one question covers the chat')

  history({ id: 'HELD', message: { ...stripped, mediaKey, directPath }, status: READ }, { id: 'HELD-2', message: stripped, status: PLAYED })
  await until(() => row('HELD').status === 'saved' && !row('HELD-2'))
  assert.equal(row('HELD').at, recent * 1000)
})

test('shows nothing for messages that were opened or have expired', async () => {
  history({ id: 'OPENED', message: stripped, status: PLAYED })
  receive({ id: 'EXPIRED', isViewOnce: true })
  receive({ id: 'EMPTY-REPLY' }, { extendedTextMessage: { text: 'ok', contextInfo: { stanzaId: 'QUOTED', participant: MONA, quotedMessage: { imageMessage: stripped } } } })
  await new Promise(resolve => setTimeout(resolve, 60))
  for (const id of ['OPENED', 'EXPIRED', 'QUOTED']) assert.equal(row(id), undefined)
})

test('saves from a reply that carries the media', async () => {
  const contextInfo = { stanzaId: 'ANSWERED', participant: MONA, quotedMessage: { viewOnceMessageV2: { message: photo } } }
  receive({ id: 'REPLY', fromMe: true }, { extendedTextMessage: { text: 'ok', contextInfo } })
  await until(() => row('ANSWERED')?.status === 'saved')
  assert.equal(row('REPLY'), undefined)
})

test('recovers old messages when history arrives', async () => {
  sock.ev.emit('messaging-history.set', { chats: [], contacts: [{ id: MONA, name: 'Mona Adel' }], messages: [{ key: { remoteJid: MONA, id: 'OLD', fromMe: false }, message: { viewOnceMessageV2: { message: photo } }, messageTimestamp: 1_750_000_000 }] })
  await until(() => row('OLD')?.status === 'saved')
  assert.equal(store.name(MONA), 'Mona Adel')
})

test('ignores my own messages and quotes of them', async () => {
  receive({ id: 'MINE', fromMe: true }, { viewOnceMessageV2: { message: photo } })
  receive({ id: 'QUOTE' }, { extendedTextMessage: { text: 'ok', contextInfo: { stanzaId: 'MINE-2', participant: ME, quotedMessage: { viewOnceMessageV2: { message: photo } } } } })
  await new Promise(resolve => setTimeout(resolve, 60))
  assert.equal(row('MINE'), undefined)
  assert.equal(row('MINE-2'), undefined)
})

test('does not bring back what was deleted', async () => {
  store.remove(uidOf('LIVE'))
  assert.equal(existsSync(store.mediaPath(uidOf('LIVE'))), false)
  receive({ id: 'LIVE' }, { viewOnceMessageV2: { message: photo } })
  await new Promise(resolve => setTimeout(resolve, 60))
  assert.equal(row('LIVE').status, 'deleted')
  assert.equal(row('LIVE').chat + row('LIVE').sender, '', 'the marker does not say who it was from')
  assert.ok(!store.all().some(({ uid }) => uid === uidOf('LIVE')))
})

test('never serves a type the sender made up', async () => {
  receive({ id: 'HTML' }, { viewOnceMessageV2: { message: { imageMessage: { ...photo.imageMessage, mimetype: 'text/html' } } } })
  await until(() => row('HTML')?.status === 'saved')
  assert.equal(row('HTML').mime, 'image/jpeg')
})

test('says why when the media is gone, and can try again', async () => {
  const working = download
  download = async () => { throw Object.assign(new Error('Gone'), { output: { statusCode: 410 } }) }
  receive({ id: 'GONE' }, { viewOnceMessageV2: { message: photo } })
  await until(() => row('GONE')?.status === 'failed')
  assert.equal(row('GONE').reason, 'expired')
  download = working
  whatsapp.retry(uidOf('GONE'))
  await until(() => row('GONE').status === 'saved')
})

test('shows the QR code, then the account', async () => {
  sock.ev.emit('connection.update', { qr: '2@test' })
  await until(() => states.at(-1).phase === 'qr')
  assert.match(states.at(-1).qr.rows[0], /^[01]+$/)
  sock.ev.emit('connection.update', { connection: 'open' })
  await until(() => states.at(-1).phase === 'online')
  assert.deepEqual(states.at(-1).me, { name: 'Me', number: '+201000000000' })
})

const voice = { audioMessage: { mimetype: 'audio/ogg; codecs=opus', mediaKey: Buffer.alloc(32, 1), directPath: '/v/x', fileLength: 6, seconds: 4, waveform: Buffer.from([1, 50, 99]), viewOnce: true } }

test('sends what it saves to my own chat, and only from now on', async () => {
  await until(() => sent.length === 1) // what was waiting goes out once it is connected, one after another
  whatsapp.setCopies(false)
  assert.equal(states.at(-1).copies, false)
  assert.equal(store.uncopied(), undefined)
  receive({ id: 'UNSENT' }, { viewOnceMessageV2: { message: photo } })
  await until(() => row('UNSENT')?.status === 'saved')
  assert.equal(row('UNSENT').payload, null)

  whatsapp.setCopies(true)
  assert.equal(states.at(-1).copies, true)
  let refused = 0
  deliver = async () => { if (!refused++) throw new Error('Connection Closed') }
  sent.length = 0
  receive({ id: 'COPY', remoteJid: GROUP, participant: MONA }, { viewOnceMessageV2: { message: photo } })
  await until(() => sent.length === 1, 400)
  const [{ key, message: { imageMessage } }] = sent
  assert.equal(key.remoteJid, ME)
  assert.equal(imageMessage.caption, 'Mona Adel\nWeekend trip\n\nhi')
  assert.equal(imageMessage.directPath, '/v/new', 'a new upload, not the file of the original')
  assert.ok(!imageMessage.viewOnce)
  await until(() => row('COPY').payload === null)
})

test('sends a voice note as one, and says who it is from', async () => {
  sent.length = 0
  receive({ id: 'VOICE' }, voice)
  await until(() => sent.length === 2, 400)
  const [{ message: { audioMessage }, key }, { message: { extendedTextMessage } }] = sent
  assert.ok(audioMessage.ptt && !audioMessage.viewOnce)
  assert.equal(audioMessage.mimetype, 'audio/ogg; codecs=opus')
  assert.equal(audioMessage.seconds, 4)
  assert.deepEqual([...audioMessage.waveform], [1, 50, 99])
  assert.equal(extendedTextMessage.text, 'Mona Adel')
  assert.equal(extendedTextMessage.contextInfo.stanzaId, key.id)

  sock.ev.emit('messages.upsert', { type: 'append', messages: [...sent] })
  await new Promise(resolve => setTimeout(resolve, 60))
  for (const { key } of sent) assert.equal(row(key.id), undefined, 'its own copies are not saved again')
})
