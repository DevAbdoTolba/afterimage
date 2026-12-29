import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findOnce } from '../src/once.js'

const key = { remoteJid: '201000000001@s.whatsapp.net', id: 'A1', fromMe: false }
const image = extra => ({ imageMessage: { mimetype: 'image/jpeg', mediaKey: Buffer.alloc(32), directPath: '/x', ...extra } })

test('finds a view-once photo in every wrapper WhatsApp uses', () => {
  for (const message of [
    { viewOnceMessage: { message: image() } },
    { viewOnceMessageV2: { message: image() } },
    { ephemeralMessage: { message: { viewOnceMessageV2: { message: image() } } } },
    image({ viewOnce: true })
  ]) {
    const [item, ...rest] = findOnce({ key, message })
    assert.equal(rest.length, 0)
    assert.equal(item.kind, 'photo')
    assert.equal(item.id, 'A1')
    assert.ok(item.content.imageMessage)
  }
})

test('finds a view-once voice note', () => {
  const [item] = findOnce({ key, message: { viewOnceMessageV2Extension: { message: { audioMessage: { ptt: true } } } } })
  assert.equal(item.kind, 'voice')
})

test('ignores ordinary messages', () => {
  assert.deepEqual(findOnce({ key, message: image() }), [])
  assert.deepEqual(findOnce({ key, message: { conversation: 'hi' } }), [])
  assert.deepEqual(findOnce({ key }), [])
})

test('reports a view-once message whose media WhatsApp kept back', () => {
  const [item] = findOnce({ key: { ...key, isViewOnce: true } })
  assert.equal(item.id, 'A1')
  assert.equal(item.content, undefined)
})

test('takes the media out of a reply, under the id of the original', () => {
  const contextInfo = { stanzaId: 'ORIGINAL', participant: key.remoteJid, quotedMessage: { viewOnceMessageV2: { message: image() } } }
  const [item] = findOnce({ key: { ...key, id: 'REPLY', fromMe: true }, message: { extendedTextMessage: { text: '.', contextInfo } } })
  assert.equal(item.id, 'ORIGINAL')
  assert.equal(item.quoted, true)
  assert.equal(item.sender, key.remoteJid)
})
