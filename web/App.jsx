import { CSPProvider } from '@base-ui/react/csp-provider'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Activity } from './Activity.jsx'
import { Eye } from './Eye.jsx'
import { Empty, Inbox, Rehearsal, peopleOf } from './Inbox.jsx'
import { Link } from './Link.jsx'
import { MeltItem, MeltMenu, MeltSwitch } from './Melt.jsx'
import { connect, now, send, sendCopies, useData } from './store.js'
import { Button, Confirm, Glass, Scene, Stay, Toasts, still, useRoomy, useWide } from './ui.jsx'
import { newPicture } from './react-bits/GlassSurface.jsx'
import { veilOf } from './veil.js'
import { Viewer } from './Viewer.jsx'
import { HELP, STATUS, STOPPED, isNew, isProblem, labelOf, nameOf } from './words.js'
import { createWorld } from './world.js'
import './style.css'

const GONE = 'The files are removed from this computer for good.'

function App() {
  const { state, about, logs, messages, loaded } = useData()
  const wide = useWide()
  const roomy = useRoomy()
  const canvas = useRef(null)
  const scene = useRef(null)
  const [world, setWorld] = useState()
  const [ready, setReady] = useState(false)
  const [browsing, setBrowsing] = useState(false) // looking at saved messages while no phone is linked
  const [open, setOpen] = useState() // the person or group on screen
  const [view, setView] = useState()
  const [ask, setAsk] = useState()
  const [activity, setActivity] = useState(false)
  const [read, setRead] = useState(0) // the last problem already looked at

  const linking = ['qr', 'linking', 'expired'].includes(state.phase) || !state.linked
  const screen = !loaded ? '' : linking && !browsing ? 'link' : 'inbox'
  const empty = messages.size === 0
  const people = useMemo(() => peopleOf(messages), [messages])
  const person = people.find(({ id }) => id === open) ?? (wide ? people[0] : undefined)

  useEffect(() => {
    let made
    try { made = createWorld(canvas.current, { still, onPicture: newPicture }) } catch { document.body.dataset.flat = '' }
    // Words and glass come up together. Glass resizes its canvas (300 wide until then) once it can draw. That takes
    // a few seconds the very first time, so the page does not wait long: a plain frosted look stands in until then.
    // The rehearsal has to be over as well: all of it is there, and it has reached the screen because more pictures follow.
    const start = performance.now()
    let pictures = 0
    const reveal = () => {
      const drawn = [...document.querySelectorAll('.glass-surface__canvas')].some(({ width }) => width !== 300)
      const played = document.querySelectorAll('.rehearsal img').length === 3
      if ((drawn && played) || performance.now() - start > 900) pictures++
      if (pictures > 3) setReady(true)
      else requestAnimationFrame(reveal)
    }
    document.fonts.ready.then(reveal)
    if (!made) return
    setWorld(made)
    const look = ({ clientX, clientY }) => made.look(clientX / innerWidth * 2 - 1, clientY / innerHeight * 2 - 1)
    if (matchMedia('(hover: hover)').matches) addEventListener('pointermove', look, { passive: true })
    return () => { removeEventListener('pointermove', look); made.stop() }
  }, [])
  useEffect(() => { if (ready) document.body.dataset.ready = '' }, [ready])
  useEffect(() => {
    if (!world || !screen) return
    world.go({ low: screen === 'link' ? 0 : 1, mood: ['offline', 'stopped', 'gone'].includes(state.phase) ? 0 : 1, x: wide && !empty ? .72 : .5, y: empty ? .34 : wide ? .21 : .18 })
  }, [world, screen, state.phase, wide, empty])
  useEffect(() => {
    if (state.phase !== 'linking') return
    const beat = setInterval(() => world?.pulse(), 2600) // the wave says it is working
    return () => clearInterval(beat)
  }, [world, state.phase])
  useEffect(() => { if (state.linked) setBrowsing(false) }, [state.linked])
  useEffect(() => { if (world) return void (arrive = () => world.pulse()) }, [world])

  const unseen = [...messages.values()].filter(isNew).length
  useEffect(() => { document.title = unseen ? `(${unseen}) Afterimage` : 'Afterimage' }, [unseen])

  const problems = logs.filter(isProblem)
  const unread = activity ? 0 : problems.filter(({ at }) => at > Math.max(read, about.startedAt ?? 0)).length
  const bad = ['offline', 'stopped', 'gone'].includes(state.phase)

  /** The cover and the picture have to be in hand before the movement between them starts. */
  const show = async (uid, from) => {
    const veil = await veilOf(messages.get(uid))
    if (messages.get(uid).kind === 'photo') await Object.assign(new Image(), { src: `/media/${uid}` }).decode().catch(() => {})
    setView({ uid, veil, from })
  }

  const aside = screen === 'link' && !wide // the switch lies on the page there, not in the menu
  const actions = [
    !state.linked && screen === 'inbox' && ['link', 'Link a phone', () => setBrowsing(false)],
    state.phase === 'online' && ['unlink', 'Unlink this phone', () => setAsk({ title: 'Unlink from WhatsApp?', text: 'Saved messages stay. New ones stop until you scan a code again.', action: 'Unlink', run: () => send('unlink') })],
    screen === 'inbox' && person && ['delete', `Delete all from ${nameOf(person.chat)}`, () => setAsk({ title: `Delete everything from ${nameOf(person.chat)}?`, text: GONE, action: 'Delete all', run: () => send('deleteChat', { chat: person.id }) }), true],
    !empty && ['delete', 'Delete all messages', () => setAsk({ title: 'Delete all messages?', text: GONE, action: 'Delete all', run: () => send('deleteAll') }), true]
  ].filter(Boolean)

  return <>
    <div ref={scene} className="scene" aria-hidden="true"><canvas ref={canvas}/><div className="dusk" data-screen={screen}/></div>
    <Scene.Provider value={scene}>
    {!ready && <Rehearsal/>}
    <Stay ms={700}>{screen === 'link' && <Link world={world} state={state} saved={!empty} onBrowse={() => setBrowsing(true)}/>}</Stay>
    <Stay ms={260}>{screen === 'inbox' && empty && <Empty/>}</Stay>
    <Stay ms={260}>{screen === 'inbox' && !empty && <Inbox copies={state.copies} people={people} person={person} onOpen={setOpen} onView={show}/>}</Stay>

    <div className="brand">
      <Eye awake={!bad}/>
      <p>Afterimage</p>
      {(screen === 'inbox' || bad) && <p className="status" role="status" data-bad={bad || !state.linked}>{STATUS[state.phase] ?? 'No phone linked'}</p>}
    </div>
    <div className="bar">
      <Button icon="activity" label={roomy ? undefined : 'Activity'} count={unread} onClick={() => { setRead(problems.at(-1)?.at ?? 0); setActivity(true) }}>{roomy && 'Activity'}</Button>
      {state.phase !== 'gone' && (!aside || actions.length > 0) && (
        <MeltMenu icon="more" label="Menu">
          {state.me && <p dir="auto">{state.me.name ?? 'Linked phone'}<small>{state.me.number}</small></p>}
          {!aside && <MeltSwitch icon="phone" on={state.copies !== false} onChange={sendCopies}>Send to my own chat</MeltSwitch>}
          {actions.map(([icon, words, run, danger]) => <MeltItem key={words} icon={icon} danger={danger} onClick={run}>{words}</MeltItem>)}
        </MeltMenu>
      )}
    </div>
    <Activity open={activity} onClose={() => { setRead(now().logs.findLast(isProblem)?.at ?? 0); setActivity(false) }}/>
    </Scene.Provider>

    {screen === 'inbox' && ['stopped', 'gone'].includes(state.phase) && (
      <Glass kind="panel" className="notice" role="alert">
        <p><strong>{HELP[state.phase][0]}</strong>{STOPPED[state.code] ?? HELP[state.phase][1]}</p>
        {state.phase === 'stopped' && <Button kind="green" icon="retry" onClick={() => send('renew')}>Try again</Button>}
      </Glass>
    )}

    <Viewer view={view} setView={setView} onDelete={message => setAsk({
      title: `Delete this ${labelOf(message).toLowerCase()}?`, text: 'The file is removed from this computer for good.', action: 'Delete',
      run: () => { setView(); send('delete', { uid: message.uid }) }
    })}/>
    <Confirm ask={ask} onClose={() => setAsk()}/>
    <Toasts/>
  </>
}

let arrive = () => {}
connect(() => arrive()) // a wave leaves the pupil when a message is saved
createRoot(document.getElementById('app')).render(<CSPProvider disableStyleElements><App/></CSPProvider>)
