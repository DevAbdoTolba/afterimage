import { useEffect, useRef } from 'react'
import { still } from './ui.jsx'

const random = (from, to) => from + Math.random() * (to - from)

/** The logo is alive: it blinks, follows the mouse and looks around when nothing moves. While WhatsApp is out of reach it dozes. */
export function Eye({ awake }) {
  const mark = useRef(null)
  const rays = useRef(null)
  const pupil = useRef(null)

  useEffect(() => {
    if (still) return
    let blinking, resting
    const look = (x, y) => { // -1 to 1 each way
      rays.current.style.transform = `translate(${x * 9}px, ${y * 7}px) scale(${1 - Math.abs(x) * .1}, ${1 - Math.abs(y) * .1})`
      pupil.current.style.transform = `translate(${x * 26}px, ${y * 21}px)`
    }
    const wander = () => {
      const side = Math.random()
      if (side < .4) look(0, 0)
      else look(random(.6, 1) * (side < .7 ? -1 : 1), random(-.5, .5))
      resting = setTimeout(wander, random(1200, 3400))
    }
    const follow = ({ clientX, clientY }) => {
      const { left, top, width, height } = mark.current.getBoundingClientRect()
      const [x, y] = [clientX - left - width / 2, clientY - top - height / 2], far = Math.hypot(x, y) || 1
      const reach = Math.min(1, far / 90)
      look(x / far * reach, y / far * reach)
      clearTimeout(resting)
      resting = setTimeout(wander, 2600)
    }
    const blink = () => {
      const shut = { transform: 'scaleY(.05)' }, open = { transform: 'none' }
      const twice = Math.random() < .22
      mark.current.animate(twice ? [open, shut, open, shut, open] : [open, { ...shut, offset: .38 }, open], { duration: twice ? 420 : 230, easing: 'ease-in-out' })
      blinking = setTimeout(blink, random(2600, 6400))
    }
    if (!awake) return look(0, .7)
    blinking = setTimeout(blink, 1600)
    resting = setTimeout(wander, 2400)
    addEventListener('pointermove', follow, { passive: true })
    return () => { clearTimeout(blinking); clearTimeout(resting); removeEventListener('pointermove', follow) }
  }, [awake])

  return (
    <svg className="living" viewBox="0 0 256 256" data-awake={awake} aria-hidden="true">
      <g ref={mark}>
        <use ref={rays} href="#rays"/>
        <circle ref={pupil} cx="128" cy="128" r="25"/>
      </g>
    </svg>
  )
}
