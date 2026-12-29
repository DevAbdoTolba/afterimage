import { useEffect, useRef, useState } from 'react'
import { send } from './store.js'
import { Button, Glass, Icon, Scroll, Search, Tabs, useWide } from './ui.jsx'
import { BARS, veilOf } from './veil.js'
import { clock, dayOf, idOf, initials, isNew, labelOf, lengthOf, nameOf, sizeOf, summary, when } from './words.js'

const KINDS = [['all', 'All', 'grid'], ['photo', 'Photos', 'photo'], ['video', 'Videos', 'video'], ['voice', 'Voice', 'voice']]

/** Everyone who sent something, the latest first. */
export const peopleOf = messages => {
  const all = [...messages.values()].sort((a, b) => b.at - a.at)
  return [...Map.groupBy(all, message => message.chat.id)].map(([id, list]) => ({ id, chat: list[0].chat, list }))
}

export const Empty = ({ leaving }) => (
  <main className="empty" inert={leaving}>
    <h1>No messages yet</h1>
    <p>View-once photos, videos and voice notes appear here as they arrive.</p>
  </main>
)

export function Inbox({ copies, people, person, onOpen, onView, leaving }) {
  const wide = useWide()
  const [kind, setKind] = useState('all')
  const kinds = person ? KINDS.filter(([key]) => key === 'all' || person.list.some(message => message.kind === key)) : []
  const shown = kinds.some(([key]) => key === kind) ? kind : 'all'
  const tabs = kinds.length > 2 && <Tabs label="Kind" tall={!wide} value={shown} onChange={setKind} items={kinds.map(([key, words, icon]) => wide ? [key, words] : [key, words, icon])}/>
  return (
    <main className="inbox" inert={leaving}>
      {(wide || !person) && <People copies={copies} people={people} open={person?.id} onOpen={onOpen}/>}
      {!wide && person && <Button icon="back" label="Back" className="back" onClick={() => onOpen()}/>}
      {tabs && <div className="kinds">{tabs}</div>}
      {person && <Chat key={person.id} person={person} kind={shown} onView={onView}/>}
    </main>
  )
}

/**
 * The graphics card takes up to a second to learn how to paint this screen, and nothing on the page moves meanwhile.
 * So it is shown once, too faint to see, before the page itself comes up, and not when the first message arrives:
 * a cover being saved, one whose picture fades in, one that is there already, and a face.
 */
export function Rehearsal() {
  const [{ people, face }] = useState(() => {
    const chat = { id: 'none' }
    const list = ['saving', 'saved', 'saved'].map((status, i) => ({ uid: `none ${i}`, kind: 'none', status, at: i, chat, sender: chat }))
    const face = Object.assign(document.createElement('canvas'), { width: 256, height: 256 })
    face.getContext('2d').fillRect(0, 0, 256, 256)
    return { people: [{ id: chat.id, chat, list }], face: face.toDataURL('image/jpeg') }
  })
  return <div className="rehearsal" inert><Inbox people={people} person={people[0]}/><span className="face"><img src={face} alt=""/></span></div>
}

function People({ copies, people, open, onOpen }) {
  const [words, setWords] = useState('')
  const found = people.filter(({ chat }) => `${nameOf(chat)} ${chat.number ?? ''}`.toLowerCase().includes(words.trim().toLowerCase()))
  const saved = people.flatMap(({ list }) => list).filter(({ status }) => status === 'saved')
  return (
    <Glass kind="panel" width="var(--side)" height="calc(100dvh - 2 * var(--edge))" className="side" interactive={false}>
      <nav aria-label="People">
        <Search label="Search people" value={words} onChange={setWords}/>
        <Scroll as="ul">
          {found.map(({ id, chat, list }) => {
            const fresh = list.filter(isNew).length
            return (
              <li key={id}>
                <button type="button" aria-current={id === open} onClick={() => onOpen(id)}>
                  <span className="face" data-new={fresh > 0} aria-hidden="true">{chat.face ? <img src={`/face/${chat.id}?${chat.face}`} alt="" draggable="false"/> : initials(chat)}</span>
                  <span className="who"><strong dir="auto">{nameOf(chat)}</strong><small>{summary(list)}</small></span>
                  <span className="aside"><time>{when(list[0].at)}</time>{fresh > 0 && <b className="count">{fresh}</b>}</span>
                </button>
              </li>
            )
          })}
          {!found.length && <li className="none">No one matches.</li>}
        </Scroll>
        <p className="stored"><Icon name="lock"/><span>{saved.length} saved, {sizeOf(saved)}</span><span>{copies === false ? 'Only on' : 'On'} this computer</span></p>
      </nav>
    </Glass>
  )
}

function Chat({ person: { chat, list }, kind, onView }) {
  const shown = list.filter(message => kind === 'all' || message.kind === kind)
  return (
    <Scroll as="section" className="chat" aria-labelledby="name">
      <header>
        <h1 id="name" dir="auto">{nameOf(chat)}</h1>
        <p>{[chat.name && chat.number, summary(list)].filter(Boolean).join(', ')}</p>
      </header>
      {[...Map.groupBy(shown, ({ at }) => dayOf(at))].map(([day, items]) => (
        <section key={day}>
          <h2>{day}</h2>
          <ul>{items.map(message => <Cover key={message.uid} message={message} onView={onView}/>)}</ul>
        </section>
      ))}
    </Scroll>
  )
}

const WHY = {
  withheld: () => 'Getting it from your phone',
  failed: ({ reason }) => reason === 'expired' ? 'WhatsApp no longer has this file' : 'The download did not finish'
}

/** Nothing of the message can be made out from here. Opening it is a choice. */
function Cover({ message, onView }) {
  const { uid, status, kind, seconds, chat, sender, at } = message
  const box = useRef(null)
  const [veil, setVeil] = useState()
  const saved = status === 'saved'
  const why = WHY[status]?.(message)

  useEffect(() => {
    if (!saved) return
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      watch.disconnect()
      veilOf(message).then(setVeil)
    }, { rootMargin: '300px' })
    watch.observe(box.current)
    return () => watch.disconnect()
  }, [saved, uid])

  const open = () => status === 'failed' ? send('retry', { uid }) : onView(uid, box.current.getBoundingClientRect())
  return (
    <li className="message" data-status={status} data-kind={kind}>
      <button type="button" ref={box} className="cover" data-uid={uid} disabled={!saved && status !== 'failed'} onClick={open}
        aria-label={`${labelOf(message)}, ${clock(at)}${status === 'failed' ? ', try again' : ''}`}>
        <Veil veil={veil} kind={kind}/>
        <span className="mark"><Icon name={why ? 'lid' : 'eye'}/></span>
        {why && <span className="why">{why}</span>}
        <span className="top">
          {isNew(message) && <b>New</b>}
          {chat.group && <span dir="auto">{nameOf(sender)}</span>}
        </span>
        <span className="line">
          <Icon name={status === 'failed' ? 'retry' : status === 'saving' ? 'save' : kind in { photo: 1, video: 1, voice: 1 } ? kind : 'photo'}/>
          <span>{status === 'failed' ? 'Try again' : status === 'saving' ? 'Saving' : seconds ? lengthOf(seconds) : labelOf(message)}</span>
          <time>{clock(at)}</time>
        </span>
      </button>
      <small title="Message id">{idOf(message)}</small>
    </li>
  )
}

/** The covered look of a message. The viewer starts from the same one, so opening is one movement. */
export function Veil({ veil, kind }) {
  if (kind === 'voice') return <span className="veil waves"><Bars bars={veil?.bars}/></span>
  return <span className="veil">{veil?.image && <img src={veil.image} alt="" draggable="false"/>}</span>
}

export const Bars = ({ bars = Array(BARS).fill(.12), done = 0 }) => (
  <svg className="bars" viewBox={`0 0 ${bars.length * 5} 60`} preserveAspectRatio="none" aria-hidden="true">
    {bars.map((loud, i) => <rect key={i} x={i * 5 + 1} y={30 - loud * 28} width="3" height={loud * 56} rx="1.5" data-done={i / bars.length < done}/>)}
  </svg>
)
