// The design system. Glass is React Bits' Glass Surface, behaviour is Base UI, and every control on the page comes from here.
import { AlertDialog } from '@base-ui/react/alert-dialog'
import { Drawer } from '@base-ui/react/drawer'
import { ScrollArea } from '@base-ui/react/scroll-area'
import { Switch as BaseSwitch } from '@base-ui/react/switch'
import { Tabs as BaseTabs } from '@base-ui/react/tabs'
import { Toast } from '@base-ui/react/toast'
import { cloneElement, createContext, useContext, useEffect, useRef, useState } from 'react'
import GlassSurface, { GlassGroup, GlassLens } from './react-bits/GlassSurface.jsx'

/**
 * One material, React Bits' own, in a few strengths of tint. Nothing on the page mixes its own.
 * Shapes follow one rule: a control is a 44px capsule (22), a panel holds its contents 10 in from its edge (22 + 10 = 32),
 * so every corner inside a corner shares its centre.
 */
const PANEL = 32
const GLASS = {
  clear: { tint: '#08261f', tintOpacity: .3 }, // controls
  panel: { tint: '#08261f', tintOpacity: .7, frost: 16, interactive: false, elasticity: .4 }, // things you read on
  inlay: { tint: '#2b4c41', tintOpacity: .82, frost: 16 }, // controls on a panel: a lighter piece of it, never glass on glass
  green: { tint: '#25d366', tintOpacity: .94 }, // the one thing to do
  lens: { tint: '#ffffff', tintOpacity: 0, frost: 0, refraction: 1.7, depth: 44, dispersion: .35, shine: 1.3, shadow: .8 } // around the code
}

/** Glass bends only the world behind the page, so it looks the same whatever scrolls past, and stays fast. Outside of this, it bends the whole page. */
export const Scene = createContext()

/** Set for what lies on a panel, and whether that panel is moving: glass stretches as it moves, and buttons must not turn into eggs on the way. */
const Panel = createContext()

export function Glass({ kind = 'clear', radius = kind === 'panel' ? PANEL : 22, width = 'auto', height = 'auto', ...rest }) {
  const scene = useContext(Scene), panel = useContext(Panel)
  const look = GLASS[panel && scene && kind === 'clear' ? 'inlay' : kind]
  return <GlassSurface {...look} {...panel?.moving && { elasticity: 0 }} backdrop={scene} followPointer adaptive={false} intro={false} borderRadius={radius} width={width} height={height} {...rest}/>
}

/** Controls that stand in a row melt into each other when one of them swells under a press. */
export const Row = props => <GlassGroup backdrop={useContext(Scene)} merge={8} followPointer {...props}/>

export const Icon = ({ name, ...rest }) => <svg aria-hidden="true" {...rest}><use href={`#i-${name}`}/></svg>

/** With children it is a pill, without them a circle named by `label`. */
export function Button({ icon, label, kind, children, count, as: Tag = 'button', className = '', ...rest }) {
  return (
    <Glass kind={kind} height={44} width={children ? 'auto' : 44} className={`button ${kind ?? ''} ${className}`} style={{ flex: 'none' }}>
      <Tag type={Tag === 'button' ? 'button' : undefined} aria-label={label} title={children ? undefined : label} data-wide={children ? '' : undefined} {...rest}>
        {icon && <Icon name={icon}/>}
        {children && <span>{children}</span>}
        {count > 0 && <b className="count">{count}</b>}
      </Tag>
    </Glass>
  )
}

/** `items` is `[[value, words, icon?], …]`. The marker is a drop of glass you can drag. */
export function Tabs({ items, value, onChange, label, tall }) {
  const face = ([key, words, icon], Tag, props) => <Tag key={key} {...props}>{icon && <Icon name={icon}/>}<span>{words}</span></Tag>
  const at = items.findIndex(([key]) => key === value)
  return (
    <BaseTabs.Root value={value} onValueChange={onChange} className={`tabs ${tall ? 'tall' : ''}`}>
      <Glass height={tall ? 64 : 44} radius={tall ? 32 : 22}>
        <BaseTabs.List className="strip" aria-label={label} activateOnFocus>
          {items.map(item => face(item, BaseTabs.Tab, { value: item[0], nativeButton: true }))}
        </BaseTabs.List>
        <GlassLens control={tall ? 'tabs' : 'segments'} value={at} onChange={next => items[next] && onChange(items[next][0])} tint="#f0fff629">
          <div className="strip">{items.map(item => face(item, 'span'))}</div>
        </GlassLens>
      </Glass>
    </BaseTabs.Root>
  )
}

/** The moving part of a switch. The drop answers to the mouse itself, so what holds it must not hear that click as well. */
export const Flip = ({ on, onChange }) => {
  const mine = event => { if (event.detail) event.stopPropagation() }
  return (
    <Glass bare width={63} height={28} radius={14} className="switch" onClick={mine} onMouseUp={mine}>
      <div className="groove"/>
      <GlassLens control="switch" inset={2} value={Number(on)} onChange={next => onChange(next === 1)}/>
    </Glass>
  )
}

/** A switch and its name in one capsule, for the page itself. All of it can be pressed. In a menu the name is plain text. */
export const Toggle = ({ on, onChange, children }) => (
  <Glass height={44}>
    <BaseSwitch.Root checked={on} onCheckedChange={onChange} render={<div/>} className="toggle"><span>{children}</span><Flip on={on} onChange={onChange}/></BaseSwitch.Root>
  </Glass>
)

export const Search = ({ label, value, onChange }) => (
  <label className="search"><Icon name="search"/><input type="search" placeholder={label} aria-label={label} value={value} onChange={event => onChange(event.target.value)}/></label>
)

/** The bar floats over what it scrolls and takes no room. It shows while the mouse moves there or the list does, then leaves. */
export function Scroll({ as: Tag, className = '', children, ...rest }) {
  const box = useRef(null)
  const timer = useRef()
  const show = () => {
    box.current.dataset.awake = ''
    clearTimeout(timer.current)
    timer.current = setTimeout(() => box.current?.removeAttribute('data-awake'), 1100)
  }
  return (
    <ScrollArea.Root ref={box} className={`scroll ${className}`} onPointerMove={show} onScrollCapture={show}>
      <ScrollArea.Viewport className="view">
        <ScrollArea.Content render={<Tag/>} style={{ minWidth: 0 }} {...rest}>{children}</ScrollArea.Content>
      </ScrollArea.Viewport>
      <ScrollArea.Scrollbar className="rail"><ScrollArea.Thumb className="thumb"/></ScrollArea.Scrollbar>
    </ScrollArea.Root>
  )
}

const media = query => {
  const list = matchMedia(query)
  return () => {
    const [matches, set] = useState(list.matches)
    useEffect(() => { const change = () => set(list.matches); list.addEventListener('change', change); return () => list.removeEventListener('change', change) }, [])
    return matches
  }
}
export const useWide = media('(min-width: 901px)') // two columns, dialogs instead of sheets
export const useRoomy = media('(min-width: 1081px)') // words on the buttons as well
export const still = matchMedia('(prefers-reduced-motion: reduce)').matches

/** What was on screen stays `ms` longer, as it last looked and marked `leaving`, so it can go out and not just vanish. */
export function Stay({ ms, children }) {
  const [last, setLast] = useState(children)
  if (children && children !== last) setLast(children)
  const gone = !children
  useEffect(() => {
    if (!gone) return
    const end = setTimeout(() => setLast(), still ? 0 : ms)
    return () => clearTimeout(end)
  }, [gone])
  return children || (last && cloneElement(last, { leaving: true }))
}

const [STILL, MOVING] = [{ moving: false }, { moving: true }]
/** Slides in from the side on a computer and up from the bottom on a phone. Swipe it away either way. */
export function Sheet({ open, onClose, title, tools, side = 'right', className = '', children }) {
  const wide = useWide()
  const [there, setThere] = useState(false)
  return (
    <Drawer.Root open={open} onOpenChange={next => next || onClose()} onOpenChangeComplete={setThere} swipeDirection={wide ? side : 'down'}>
      <Drawer.Portal>
        <Drawer.Backdrop className="shade"/>
        <Drawer.Viewport className="sheet-room">
          <Drawer.Popup className={`sheet ${className}`} render={<Glass kind="panel" elasticity={0} width={wide ? 460 : '100%'} height={wide ? 'calc(100dvh - 32px)' : 'auto'}/>}>
            <Drawer.Content className="sheet-body">
              <Panel value={open && there ? STILL : MOVING}>
                <header><Drawer.Title>{title}</Drawer.Title>{tools}<Drawer.Close render={<Button icon="close" label="Close"/>}/></header>
                {children}
              </Panel>
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  )
}

/** `ask` is `{ title, text, action, run }`, or nothing. */
export function Confirm({ ask, onClose }) {
  const [last, setLast] = useState(ask)
  if (ask && ask !== last) setLast(ask) // keeps the words in place while it closes
  return (
    <AlertDialog.Root open={Boolean(ask)} onOpenChange={next => next || onClose()}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="shade"/>
        <AlertDialog.Popup className="confirm" render={<Glass kind="panel" width="min(360px, calc(100vw - 32px))"/>}>
          <div className="confirm-body">
            <AlertDialog.Title>{last?.title}</AlertDialog.Title>
            <AlertDialog.Description>{last?.text}</AlertDialog.Description>
            <div>
              <button type="button" className="plain" onClick={onClose}>Cancel</button>
              <button type="button" className="plain danger" onClick={() => { onClose(); last.run() }}>{last?.action}</button>
            </div>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}

export const toasts = Toast.createToastManager()

export const Toasts = () => (
  <Toast.Provider toastManager={toasts} timeout={3200} limit={1}><ToastList/></Toast.Provider>
)
function ToastList() {
  const { toasts: list } = Toast.useToastManager()
  return (
    <Toast.Portal>
      <Toast.Viewport className="toasts">
        {list.map(toast => (
          <Toast.Root key={toast.id} toast={toast} swipeDirection="down" className="toast" render={<Glass kind="panel" height={44} radius={22}/>}>
            <Toast.Content className="toast-body"><Icon name={toast.data?.icon ?? 'info'}/><Toast.Title/></Toast.Content>
          </Toast.Root>
        ))}
      </Toast.Viewport>
    </Toast.Portal>
  )
}
