import { useState } from 'react'
import { send, useData } from './store.js'
import { Button, Icon, Scroll, Search, Sheet, Tabs, toasts } from './ui.jsx'
import { STATUS, clock, dayOf, detailOf, exact, isProblem, sizeOf, summary } from './words.js'

/** For developers: what is running, where, and everything it has done. */
export function Activity({ open, onClose }) {
  const { state, about, logs, messages } = useData()
  const [level, setLevel] = useState('all')
  const [words, setWords] = useState('')
  const saved = [...messages.values()].filter(({ status }) => status === 'saved')
  const facts = open ? Object.entries({
    Status: (STATUS[state.phase] ?? 'No phone linked') + (state.code ? ` (code ${state.code})` : ''),
    Saved: `${summary(saved)}, ${sizeOf(saved)}`,
    Folder: about.folder,
    'Running since': `${dayOf(about.startedAt)} at ${clock(about.startedAt)}`,
    System: `Node.js ${about.node}, ${about.system}`
  }) : []
  const wanted = words.trim().toLowerCase()
  const rows = open ? logs.filter(entry => (level === 'all' || isProblem(entry)) && (!wanted || `${entry.event} ${entry.detail ?? ''}`.toLowerCase().includes(wanted))).toReversed().slice(0, 400) : []

  const copy = async () => {
    const lines = logs.slice(-300).map(entry => `${new Date(entry.at).toISOString()} ${entry.level.padEnd(5)} ${entry.event}  ${detailOf(entry)}`)
    await navigator.clipboard.writeText([...facts.map(fact => fact.join(': ')), '', ...lines].join('\n'))
    toasts.add({ title: 'Report copied', data: { icon: 'copy' } })
  }
  return (
    <Sheet open={open} onClose={onClose} title="Activity" className="activity" tools={<>
      <Button icon="copy" label="Copy report" onClick={copy}/>
      <Button icon="delete" label="Clear" onClick={() => send('clearLogs')}/>
    </>}>
      <dl>{facts.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
      <div className="filters">
        <Tabs label="Level" value={level} onChange={setLevel} items={[['all', 'All'], ['problems', 'Problems']]}/>
        <Search label="Search" value={words} onChange={setWords}/>
      </div>
      <Scroll as="ol">
        {rows.map((entry, i) => (
          <li key={`${entry.at} ${rows.length - i}`} data-level={entry.level}>
            <Icon name={isProblem(entry) ? entry.level : 'info'}/>
            <p>{entry.event}<small>{detailOf(entry)}</small></p>
            <time title={new Date(entry.at).toLocaleString()}>{exact(entry.at)}</time>
          </li>
        ))}
        {!rows.length && <li className="none">{wanted || level !== 'all' ? 'Nothing matches.' : 'Nothing has happened yet.'}</li>}
      </Scroll>
    </Sheet>
  )
}
