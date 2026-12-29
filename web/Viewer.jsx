import { Dialog } from '@base-ui/react/dialog'
import { Drawer } from '@base-ui/react/drawer'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Bars, Veil } from './Inbox.jsx'
import { send, useData } from './store.js'
import { Button, Glass, Icon, Row, still, useWide } from './ui.jsx'
import { veilOf } from './veil.js'
import { clock, dayOf, idOf, labelOf, lengthOf, nameOf } from './words.js'

const EASE = 'cubic-bezier(.32, .72, 0, 1)'

/** One message, uncovered. A dialog on a computer, a sheet you can swipe away on a phone. `view` is `{ uid, veil, from }`. */
export function Viewer({ view, setView, onDelete }) {
  const { messages } = useData()
  const wide = useWide()
  const popup = useRef(null)
  const [last, setLast] = useState(view)
  if (view && view !== last) setLast(view) // keeps the picture in place while it closes
  const message = messages.get((view ?? last)?.uid)
  const open = Boolean(view && message)
  const list = message ? [...messages.values()].filter(m => m.chat.id === message.chat.id && m.status === 'saved').sort((a, b) => b.at - a.at) : []
  const at = list.findIndex(({ uid }) => uid === message?.uid)
  const step = by => { const next = list[at + by]; if (next) veilOf(next).then(veil => setView({ uid: next.uid, veil })) }

  useEffect(() => { if (view && message && !message.seen) send('seen', { uid: view.uid }) }, [view?.uid])
  // A private picture should not stay on screen once you look away.
  useEffect(() => {
    const leave = () => { if (document.hidden) setView() }
    document.addEventListener('visibilitychange', leave)
    return () => document.removeEventListener('visibilitychange', leave)
  }, [])

  if (!message) return null
  const Root = wide ? Dialog : Drawer
  const keys = ({ key, target }) => {
    if (target.matches('video, input')) return
    if (key === 'ArrowRight') step(1)
    if (key === 'ArrowLeft') step(-1)
  }
  const from = message.chat.group ? `${nameOf(message.sender)} in ${nameOf(message.chat)}` : nameOf(message.chat)
  const head = <>
    <Root.Title dir="auto">{from}</Root.Title>
    <Root.Description>{dayOf(message.at)}, {clock(message.at)}, id {idOf(message)}</Root.Description>
  </>
  const print = <Print key={message.uid} message={message} veil={(view ?? last).veil} from={wide ? (view ?? last).from : undefined} open={open}/>
  const caption = message.caption && <p className="caption" dir="auto">{message.caption}</p>
  const tools = (
    <Row className="tools">
      <Button icon="back" label="Previous" disabled={at <= 0} onClick={() => step(-1)}/>
      <Button icon="next" label="Next" disabled={at === list.length - 1} onClick={() => step(1)}/>
      <Button as="a" icon="save" href={`/media/${message.uid}`} download={`${message.kind}-${message.uid}.${message.mime.split('/')[1].split(';')[0].replace('jpeg', 'jpg')}`}>Save a copy</Button>
      <Button icon="delete" label="Delete" onClick={() => onDelete(message)}/>
    </Row>
  )

  if (wide) {
    return (
      <Dialog.Root open={open} onOpenChange={next => next || setView()}>
        <Dialog.Portal>
          <Dialog.Backdrop className="shade deep"/>
          <Dialog.Popup className="viewer" ref={popup} initialFocus={popup} onKeyDown={keys}>
            <header><div>{head}</div><Dialog.Close render={<Button icon="close" label="Close"/>}/></header>
            <Dialog.Close className="away" aria-hidden="true" tabIndex={-1}/>
            {print}
            {caption}
            {tools}
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    )
  }
  return (
    <Drawer.Root open={open} onOpenChange={next => next || setView()}>
      <Drawer.Portal>
        <Drawer.Backdrop className="shade deep"/>
        <Drawer.Viewport className="sheet-room">
          <Drawer.Popup className="sheet viewer-sheet" render={<Glass kind="panel" width="100%"/>}>
            <Drawer.Content className="sheet-body">
              <div className="viewer-head">{head}</div>
              {print}
              {caption}
              {tools}
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  )
}

/** The cover lifts off the page, then opens like an eye: two lids part and the picture is there. */
function Print({ message, veil, from, open }) {
  const { uid, kind } = message
  const src = `/media/${uid}`
  const frame = useRef(null)
  const [ready, setReady] = useState(false)
  const [broken, setBroken] = useState(false)
  const ratio = kind === 'voice' ? 16 / 10 : (veil?.width ?? 3) / (veil?.height ?? 4)

  useLayoutEffect(() => {
    if (!from || still) return
    const to = frame.current.getBoundingClientRect()
    const scale = Math.max(from.width / to.width, from.height / to.height)
    const [x, y] = [from.left + from.width / 2 - to.left - to.width / 2, from.top + from.height / 2 - to.top - to.height / 2]
    const [cutX, cutY] = [(to.width - from.width / scale) / 2, (to.height - from.height / scale) / 2]
    frame.current.animate([
      { transform: `translate(${x}px, ${y}px) scale(${scale})`, clipPath: `inset(${cutY}px ${cutX}px round ${22 / scale}px)` },
      { transform: 'none', clipPath: 'inset(0px 0px round 32px)' }
    ], { duration: 520, easing: EASE })
  }, [])

  const show = () => setReady(true)
  const fail = () => setBroken(true)
  return (
    <figure ref={frame} className="print" data-kind={kind} data-ready={ready} data-open={open} style={{ '--ratio': ratio }}>
      <Veil veil={veil} kind={kind}/>
      <span className="mark"><Icon name="eye"/></span>
      <div className="lids">
        {kind === 'photo' && <img src={src} alt={labelOf(message)} onLoad={show} onError={fail} draggable="false"/>}
        {kind === 'video' && <video src={src} controls autoPlay playsInline loop onLoadedData={show} onError={fail}/>}
        {kind === 'voice' && <Voice src={src} bars={veil?.bars} seconds={message.seconds} onReady={show} onError={fail}/>}
      </div>
      {broken && <p role="alert">This file could not be opened.</p>}
    </figure>
  )
}

function Voice({ src, bars, seconds, onReady, onError }) {
  const audio = useRef(null)
  const [playing, setPlaying] = useState(false)
  const [at, setAt] = useState(0)
  const [whole, setWhole] = useState(seconds || 1)
  useEffect(() => {
    if (!playing) return
    let frame
    const follow = () => { setAt(audio.current.currentTime); frame = requestAnimationFrame(follow) }
    follow()
    return () => cancelAnimationFrame(frame)
  }, [playing])
  return (
    <div className="voice">
      <audio ref={audio} src={src} autoPlay onError={onError} onLoadedMetadata={({ target }) => { if (Number.isFinite(target.duration)) setWhole(target.duration); onReady() }}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setAt(0)}/>
      <div className="track">
        <Bars bars={bars} done={at / whole}/>
        <input type="range" min="0" max={whole} step=".01" value={at} aria-label="Position" aria-valuetext={lengthOf(at)}
          onChange={({ target }) => { audio.current.currentTime = target.value; setAt(Number(target.value)) }}/>
      </div>
      <div className="play">
        <Button kind="green" icon={playing ? 'pause' : 'play'} label={playing ? 'Pause' : 'Play'} onClick={() => playing ? audio.current.pause() : audio.current.play()}/>
        <span>{lengthOf(at)} of {lengthOf(whole)}</span>
      </div>
    </div>
  )
}
