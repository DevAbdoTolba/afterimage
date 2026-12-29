import { Menu } from '@base-ui/react/menu'
import { useEffect, useRef, useState } from 'react'
import { Flip, Glass, Icon, Row, still } from './ui.jsx'

const mix = (from, to, share) => from + (to - from) * share
const clamp = value => Math.min(1, Math.max(0, value))

/**
 * Springs that move together. `aim({ name: [goal, response, damping, kick] })` sends them off from wherever they are:
 * response in seconds, damping 1 for no bounce, kick in units a second. A unit is the size of the button.
 */
function useSprings(start) {
  const [values, draw] = useState(start)
  const run = useRef()
  run.current ??= { frame: 0, springs: Object.fromEntries(Object.entries(start).map(([name, value]) => [name, { value, goal: value, speed: 0, pull: 1, drag: 1 }])) }
  useEffect(() => () => cancelAnimationFrame(run.current.frame), [])

  const aim = goals => {
    const { springs } = run.current
    for (const [name, [goal, response, damping, kick = 0]] of Object.entries(goals)) {
      const turn = 2 * Math.PI / response
      Object.assign(springs[name], { goal, pull: turn ** 2, drag: 2 * damping * turn })
      springs[name].speed += kick
    }
    let last = performance.now()
    const step = now => {
      const all = Object.values(springs)
      const time = Math.min(.05, Math.max(0, now - last) / 1000)
      last = now
      for (let i = 0; i < 8; i++) {
        for (const spring of all) {
          spring.speed += (spring.pull * (spring.goal - spring.value) - spring.drag * spring.speed) * time / 8
          spring.value += spring.speed * time / 8
        }
      }
      const resting = still || all.every(({ value, goal, speed }) => Math.abs(value - goal) < .002 && Math.abs(speed) < .02)
      if (resting) for (const spring of all) Object.assign(spring, { value: spring.goal, speed: 0 })
      draw(Object.fromEntries(Object.entries(springs).map(([name, { value }]) => [name, value])))
      if (!resting) run.current.frame = requestAnimationFrame(step)
    }
    cancelAnimationFrame(run.current.frame)
    run.current.frame = requestAnimationFrame(step)
  }
  return [values, aim]
}

const BUTTON = 44
const WIDE = 304

/** A round button that melts into its menu and back, as glass does in React Bits. The menu opens over the button, from its top right corner. */
export function MeltMenu({ icon, label, children }) {
  const group = useRef(null)
  const actions = useRef(null)
  const [open, setOpen] = useState(false)
  const [tall, setTall] = useState(0) // of the menu, while it is on the page
  const [{ grown, dip, hop }, aim] = useSprings({ grown: 0, dip: 0, hop: 0 })
  const from = useRef(0)
  const blur = still ? 0 : Math.min(3, Math.abs(grown - from.current) * 32)
  useEffect(() => {
    from.current = grown
    if (open || !tall || grown > .01) return
    setTall(0)
    actions.current?.unmount()
  })

  const turn = (next, details) => {
    setOpen(next)
    if (next) return
    details.preventUnmountOnClose() // it leaves once it has melted back
    aim({ grown: [0, .49, .8], dip: [0, .43, .7, tall / BUTTON * 5], hop: [0, .8, .7, -5.5] })
  }
  const enter = node => {
    if (!node || tall) return
    setTall(node.offsetHeight)
    aim({ grown: [1, .35, .75], dip: [0, .43, .7, node.offsetHeight / BUTTON * 5], hop: [0, .8, .7] })
  }

  const place = (x, y, width, height) => ({ width, height, transform: `translate(${x - width / 2}px, ${y - height / 2}px)` })
  const half = BUTTON / 2
  const seed = size => Math.max(1, mix(half * clamp(grown / .15), size, grown))
  const [width, height] = [seed(WIDE), seed(tall)]
  const round = Math.min(width / 2, height / 2, mix(tall / 2, 32, clamp((grown - .35) / .4)))
  const dot = Math.max(1, mix(BUTTON, BUTTON / 4, grown))
  const words = open ? clamp((grown - .3) / .6) : clamp((grown - .6) / .35)
  const tint = mix(.3, .7, clamp(grown / .4)) // both drops, so they are one piece while they touch

  return (
    <Menu.Root open={open} onOpenChange={turn} actionsRef={actions}>
      <Row ref={group} className="melt" merge={Math.round(20 * clamp(Math.min(grown / .2, (1 - grown) / .1)))}>
        <div className="drop" style={place(WIDE - half - (WIDE - BUTTON) / 8 * grown, half + (tall - BUTTON) / 8 * grown + hop * BUTTON, dot, dot)}>
          <Glass tintOpacity={tint} width="100%" height="100%" radius={half} bare={grown > .9} className="button">
            <Menu.Trigger aria-label={label} title={open ? undefined : label} style={{ opacity: clamp(1 - grown * 1.4), scale: dot / BUTTON, filter: blur > .1 ? `blur(${blur}px)` : undefined }}><Icon name={icon}/></Menu.Trigger>
          </Glass>
        </div>
        {tall > 0 && <div className="drop" style={place(mix(WIDE - half, WIDE / 2, grown), mix(half, tall / 2, grown) + dip * BUTTON, width, height)}>
          <Glass kind="panel" tintOpacity={tint} width="100%" height="100%" radius={round}/>
        </div>}
        <Menu.Portal container={group}>
          <Menu.Positioner anchor={group} side="bottom" align="end" sideOffset={-BUTTON} collisionAvoidance={{ side: 'none', align: 'none' }} className="above">
            <Menu.Popup ref={enter} className="menu" style={{ width: WIDE, opacity: words, transform: `translate(${mix(WIDE - half, WIDE / 2, grown) - WIDE / 2}px, ${mix(half, tall / 2, grown) + dip * BUTTON - tall / 2}px) scale(${width / WIDE})`, filter: blur > .1 ? `blur(${blur}px)` : undefined }}>
              <span className="glow"/>
              {children}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Row>
    </Menu.Root>
  )
}

/** An item that is on or off. The menu stays open, so the change can be seen. */
export const MeltSwitch = ({ icon, on, onChange, children }) => (
  <Menu.CheckboxItem checked={on} onCheckedChange={onChange}><Icon name={icon}/><span>{children}</span><Flip on={on} onChange={onChange}/></Menu.CheckboxItem>
)

export const MeltItem = ({ icon, danger, children, ...rest }) => (
  <Menu.Item className={danger ? 'danger' : ''} {...rest}><Icon name={icon}/><span>{children}</span></Menu.Item>
)
