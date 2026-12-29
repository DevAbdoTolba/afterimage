import { useEffect, useRef, useState } from 'react'
import { createCode } from './code.js'
import { send, sendCopies } from './store.js'
import { Button, Glass, Icon, Tabs, Toggle, still, useWide } from './ui.jsx'
import { HELP, STOPPED } from './words.js'

const SHARE = .665 // of the round plate; its corners still clear the edge

/** The code floats in a lens over the pupil. `world` keeps the pupil behind it. On its way out the plate closes onto the pupil and lights it. */
export function Link({ world, state: { phase, qr, code, business, linked, copies }, saved, onBrowse, leaving }) {
  const wide = useWide()
  const lens = useRef(null)
  const canvas = useRef(null)
  const drawing = useRef(null)
  const [plain, setPlain] = useState(false) // no 3D here: an ordinary code still works
  const [title, help] = HELP[phase] ?? HELP.starting
  const app = business ? 'WhatsApp Business' : 'WhatsApp'
  const spent = ['expired', 'stopped', 'offline', 'gone'].includes(phase)

  useEffect(() => {
    const place = () => {
      const { offsetLeft: left, offsetTop: top, offsetWidth: width } = lens.current // where it rests, even while it moves
      world?.hold({ x: left + width / 2, y: top + width / 2, size: width * .62 })
    }
    place()
    const watch = new ResizeObserver(place)
    watch.observe(lens.current)
    addEventListener('resize', place)
    return () => { watch.disconnect(); removeEventListener('resize', place) }
  }, [world])

  useEffect(() => {
    try { drawing.current = createCode(canvas.current, { share: SHARE, still }) } catch { return setPlain(true) }
    const look = ({ clientX, clientY }) => {
      const { left, top, width } = canvas.current.getBoundingClientRect()
      const [x, y] = [clientX - left - width / 2, clientY - top - width / 2], far = Math.hypot(x, y) || 1
      drawing.current.look(x / far * Math.min(1, far / width), y / far * Math.min(1, far / width))
    }
    addEventListener('pointermove', look, { passive: true })
    return () => { removeEventListener('pointermove', look); drawing.current.stop() }
  }, [])
  useEffect(() => { if (qr) drawing.current?.show(qr) }, [qr])
  useEffect(() => drawing.current?.set({ gather: leaving || phase === 'linking' || !qr, fade: spent }), [phase, spent, qr, leaving])
  useEffect(() => {
    if (!leaving) return
    const lit = setTimeout(() => world?.pulse(), 380) // the plate has just reached the pupil
    return () => clearTimeout(lit)
  }, [world, leaving])

  return (
    <main className="link" inert={leaving}>
      <div className="lens" ref={lens} data-phase={phase}>
        <Glass kind="lens" width="100%" height="100%" radius={400} interactive={!still} intro>
          <div className="plate" role="img" aria-label={qr && !spent ? 'QR code' : title}>
            <canvas ref={canvas}/>
            {plain && qr && (
              <svg viewBox={`0 0 ${qr.size} ${qr.size}`}><path d={qr.rows.flatMap((row, y) => [...row].map((on, x) => on === '1' ? `M${x} ${y}h1v1h-1z` : '')).join('')}/></svg>
            )}
            {!plain && <Icon name="eye" className="iris"/>}
          </div>
        </Glass>
        {['expired', 'stopped'].includes(phase) && (
          <Button kind="green" icon="retry" className="renew" onClick={() => send('renew')}>{phase === 'stopped' ? 'Try again' : 'New code'}</Button>
        )}
      </div>
      <div className="words" role="status">
        <div key={phase}>
          <h1>{title}</h1>
          <p>{(phase === 'stopped' && STOPPED[code]) || help.replace('WhatsApp', app)}</p>
        </div>
      </div>
      <div className="which" data-off={linked || !['starting', 'qr', 'expired'].includes(phase)}>
        <Tabs label="App on your phone" value={business ? 'business' : 'ordinary'} onChange={app => send('app', { business: app === 'business' })} items={[['ordinary', 'WhatsApp'], ['business', 'WhatsApp Business']]}/>
        {!wide && <Toggle on={copies !== false} onChange={sendCopies}>Send to my own chat</Toggle>}
      </div>
      <footer>
        {saved
          ? <Button icon="photo" onClick={onBrowse}>Open saved messages</Button>
          : <p>{wide && <span><Icon name="lock"/>{copies === false ? 'Saved only on this computer' : 'Saved here and sent to your own chat'}</span>}<span>Unofficial. WhatsApp may restrict accounts.</span></p>}
      </footer>
    </main>
  )
}
