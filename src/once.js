// Finds view-once media inside a WhatsApp message. Pure functions, no I/O.

const KINDS = { imageMessage: 'photo', videoMessage: 'video', audioMessage: 'voice' }

/** Walks through wrapper messages (ephemeral, device-sent, view-once…) to the view-once media, if any. */
function findMedia(content, once = false, depth = 0) {
  if (!content || depth > 8) return
  for (const [key, value] of Object.entries(content)) {
    if (!value || typeof value !== 'object') continue
    if (KINDS[key] && (once || value.viewOnce)) return { kind: KINDS[key], media: value, content: { [key]: value } }
    if (value.message) {
      const found = findMedia(value.message, once || key.startsWith('viewOnce'), depth + 1)
      if (found) return found
    }
  }
}

/** The quote attached to a message: a reply carries a copy of the message it answers. */
function findQuote(content, depth = 0) {
  if (!content || depth > 8) return
  for (const value of Object.values(content)) {
    if (!value || typeof value !== 'object') continue
    if (value.contextInfo?.stanzaId && value.contextInfo.quotedMessage) return value.contextInfo
    const quote = value.message && findQuote(value.message, depth + 1)
    if (quote) return quote
  }
}

const hasKeys = media => Boolean(media?.mediaKey?.length && (media.directPath || media.url))

/**
 * Every view-once item a message brings, as `{ id, sender, fromMe, kind, content, quoted }`.
 * `content` is missing when WhatsApp announced the item but kept the media back.
 */
export function findOnce({ key, message }) {
  const items = []
  if (!key?.id) return items

  const own = findMedia(message)
  if (own || key.isViewOnce) {
    items.push({
      id: key.id,
      sender: key.participant || key.remoteJid,
      senderAlt: key.participantAlt || key.remoteJidAlt,
      fromMe: Boolean(key.fromMe),
      kind: own?.kind,
      content: hasKeys(own?.media) ? own.content : undefined
    })
  }

  const quote = findQuote(message)
  const quoted = findMedia(quote?.quotedMessage)
  if (quoted) {
    items.push({
      id: quote.stanzaId,
      sender: quote.participant || key.remoteJid,
      kind: quoted.kind,
      content: hasKeys(quoted.media) ? quoted.content : undefined,
      quoted: true
    })
  }
  return items
}
