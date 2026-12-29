// One copy of what the local server knows, kept current by its live events.
import { useSyncExternalStore } from 'react'

let data = { state: { phase: 'starting' }, about: {}, logs: [], messages: new Map(), loaded: false }
const pages = new Set()
const set = change => { data = { ...data, ...change }; for (const draw of pages) draw() }

export const useData = () => useSyncExternalStore(draw => { pages.add(draw); return () => pages.delete(draw) }, () => data)
export const now = () => data

export const addLog = entry => set({ logs: [...data.logs.slice(-1999), entry] })
const problem = event => addLog({ at: Date.now(), level: 'error', event })

export const send = (action, body = {}) => fetch(`/api/${action}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
}).then(response => { if (!response.ok) throw new Error(`${action} answered ${response.status}`) })
  .catch(error => problem(`The page could not finish: ${error.message}`))

/** Whether what is saved from now on also goes to your own chat. */
export const sendCopies = on => send('copies', { on })

/** `onArrive` runs when a message that was not here before has been saved. */
export function connect(onArrive) {
  const events = new EventSource('/api/live')
  const on = (name, handle) => events.addEventListener(name, ({ data: body }) => handle(JSON.parse(body)))
  // Afterimage was updated while this tab stayed open. Said only on connecting: snapshots also come while the page is in use.
  on('script', script => { if (import.meta.env.PROD && !document.querySelector(`script[src="${script}"]`)) location.reload() })
  on('snapshot', ({ messages, ...rest }) => {
    set({ ...rest, messages: new Map(messages.map(message => [message.uid, message])), loaded: true })
  })
  // Many tabs are open. One that nobody looks at gives up its connection until it is looked at again.
  on('rest', () => {
    if (!document.hidden) return
    events.close()
    document.addEventListener('visibilitychange', () => connect(onArrive), { once: true })
  })
  on('state', state => set({ state }))
  on('log', addLog)
  on('message', message => {
    if (message.status === 'saved' && !message.seen && data.messages.get(message.uid)?.status !== 'saved') onArrive()
    set({ messages: new Map(data.messages).set(message.uid, message) })
  })
  events.onerror = () => set({ state: { ...data.state, phase: 'gone' }, loaded: true })
}

addEventListener('error', ({ message }) => problem(`Page error: ${message}`))
addEventListener('unhandledrejection', ({ reason }) => problem(`Page error: ${reason?.message ?? reason}`))
