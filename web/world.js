// The one picture behind everything: an iris that is also a landscape.
// Seen from above it is the eye that holds the code. Seen from the ground its fibres are a wide field
// that runs to the horizon, with the pupil standing there like an eclipse. Waves always leave the pupil.
import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, IcosahedronGeometry, LinearFilter,
  LinearMipmapLinearFilter, Mesh, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Points, RepeatWrapping, Scene,
  ShaderMaterial, SphereGeometry, Vector3, WebGLRenderer, WebGLRenderTarget
} from 'three'

const REACH = 90 // how far the field runs, in pupils
const PIXELS = 1e6 // the most to draw at once: it is a soft picture, and it shares the graphics card with everything else
const STEEP = 900 // the steepest a fibre can be, to fit its slope in one byte

const NOISE = /* glsl */`
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p, vec2 period) { // repeats every period
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  vec2 a = mod(i, period), b = mod(i + 1., period);
  return mix(mix(hash(a), hash(vec2(b.x, a.y)), f.x), mix(hash(vec2(a.x, b.y)), hash(b), f.x), f.y);
}`

// Colours are written as they look on screen and mixed there, like paint.
const PAINT = /* glsl */`
uniform float uTime;
uniform vec3 uNight, uDeep, uGreen, uLight, uRose;
uniform float uMood;
float grain(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z) - .5; }
vec3 finish(vec3 c) {
  float l = dot(c, vec3(.3, .59, .11));
  c = mix(vec3(l) * vec3(.86, .98, .95), c, uMood); // the colour leaves when the connection does
  c *= mix(.62, 1., uMood);
  return c + grain(gl_FragCoord.xy + fract(uTime) * 61.) * .022;
}`

/** Draws the fibres once into a tile that repeats in both directions: fibre height, its slope, and hills. */
function weave(renderer) {
  const size = [4096, 2048]
  const target = new WebGLRenderTarget(...size, {
    wrapS: RepeatWrapping, wrapT: RepeatWrapping, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter,
    generateMipmaps: true, depthBuffer: false, anisotropy: Math.min(4, renderer.capabilities.getMaxAnisotropy())
  })
  const material = new ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      ${NOISE}
      float fibres(vec2 p) {
        p.x += .0065 * (noise(p * vec2(22, 6), vec2(22, 6)) - .5) + .0034 * (noise(p * vec2(64, 15), vec2(64, 15)) - .5);
        float sum = 0.;
        sum += .30 * pow(1. - abs(2. * noise(p * vec2(96, 2), vec2(96, 2)) - 1.), 1.5);
        sum += .30 * pow(1. - abs(2. * noise(p * vec2(190, 4) + .3, vec2(190, 4)) - 1.), 1.8);
        sum += .22 * pow(1. - abs(2. * noise(p * vec2(390, 5) + .6, vec2(390, 5)) - 1.), 2.);
        sum += .18 * noise(p * vec2(840, 9), vec2(840, 9));
        return sum;
      }
      float dunes(vec2 p) {
        p.x += .03 * (noise(p * vec2(7, 3), vec2(7, 3)) - .5);
        return .56 * noise(p * vec2(17, 3), vec2(17, 3)) + .30 * noise(p * vec2(41, 6) + .4, vec2(41, 6)) + .14 * noise(p * vec2(90, 9) + .7, vec2(90, 9));
      }
      void main() {
        vec2 d = vec2(1. / 4096., 1. / 2048.);
        float h = fibres(vUv);
        gl_FragColor = vec4(h, .5 + (fibres(vUv + vec2(d.x, 0.)) - h) / d.x / ${STEEP}., dunes(vUv), 1.);
      }`
  })
  const scene = new Scene().add(new Mesh(new PlaneGeometry(2, 2), material)), camera = new OrthographicCamera()
  const onto = work => { renderer.setRenderTarget(target); const done = work(); renderer.setRenderTarget(null); return done }
  return {
    texture: target.texture,
    prepare: () => onto(() => renderer.compileAsync(scene, camera)),
    draw() { onto(() => renderer.render(scene, camera)); material.dispose() }
  }
}

/** A disc whose rings grow outward, so it is as fine at your feet as it is around the pupil. */
function disc(around, rings) {
  const place = new Float32Array((around + 1) * (rings + 1) * 3)
  const index = new Uint32Array(around * rings * 6)
  for (let ring = 0, n = 0; ring <= rings; ring++) {
    const r = REACH ** (ring / rings)
    for (let i = 0; i <= around; i++) {
      const turn = i / around * Math.PI * 2
      place[n++] = Math.cos(turn) * r
      place[n++] = 0
      place[n++] = Math.sin(turn) * r
    }
  }
  for (let ring = 0, n = 0; ring < rings; ring++) {
    for (let i = 0; i < around; i++) {
      const a = ring * (around + 1) + i
      index.set([a, a + 1, a + around + 1, a + 1, a + around + 2, a + around + 1], n)
      n += 6
    }
  }
  return new BufferGeometry().setAttribute('position', new BufferAttribute(place, 3)).setIndex(new BufferAttribute(index, 1))
}

// Shared by the field's shape and its colour: where a point lies on the tile, and the wave passing through it.
const FIELD = /* glsl */`
uniform sampler2D uTile;
uniform float uPulse, uLow;
const float TAU = 6.2831853, SPAN = log(${REACH.toFixed(1)});
float swell(float along, float turn) { return sin(along * 7.5 - uTime * .55 + 1.4 * sin(turn * 5.) + .8 * sin(turn * 11. + along * 3.)); }
vec2 onTile(float turn, float along) {
  float w = swell(along, turn);
  float sway = w * .0016 + sin(along * 19. - uTime * .9 + turn * 9.) * .0007; // each fibre leans as the wave goes by
  return vec2(turn / TAU + sway, along / SPAN * 2. - uTime * .0045);
}
float lift(float turn, float along) { // height for each step away from the pupil
  float hill = textureLod(uTile, onTile(turn, along), 3.).b;
  return smoothstep(.1, .9, along) * (mix(.24, .15, smoothstep(1.4, 2.4, along)) * (hill - .46) + .010 * swell(along, turn));
}`

export function createWorld(canvas, { still = false, onPicture } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
  renderer.debug.checkShaderErrors = import.meta.env.DEV // asking would hold the whole page until every shader is built
  const scene = new Scene()
  const camera = new PerspectiveCamera(38, 1, .05, 400)
  const tile = weave(renderer)
  const shared = {
    uTile: { value: tile.texture }, uTime: { value: 0 }, uPulse: { value: -1 }, uLow: { value: 0 }, uMood: { value: 1 },
    uNight: { value: new Color() }, uDeep: { value: new Color() }, uGreen: { value: new Color() }, uLight: { value: new Color() }, uRose: { value: new Color() }
  }
  const ink = (name, hex) => shared[name].value.setRGB(...[16, 8, 0].map(shift => (hex >> shift & 255) / 255))
  ink('uNight', 0x04161a); ink('uDeep', 0x07463f); ink('uGreen', 0x25d366); ink('uLight', 0xd6ffe2); ink('uRose', 0xffb3a6)

  const field = new Mesh(disc(360, 110), new ShaderMaterial({
    uniforms: shared,
    vertexShader: /* glsl */`
      varying vec3 vPlace, vBig;
      uniform float uTime;
      ${FIELD}
      void main() {
        vec3 p = position;
        float r = length(p.xz), along = log(r), turn = atan(p.z, p.x);
        float e = .02, here = lift(turn, along);
        p.y = r * here;
        vPlace = p;
        vec3 away = vec3(cos(turn), 0., sin(turn)), side = vec3(-away.z, 0., away.x);
        vBig = vec3(0, 1, 0) - side * (lift(turn + e, along) - here) / e - away * (here + (lift(turn, along + e) - here) / e);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vPlace, vBig;
      ${PAINT}
      ${FIELD}
      void main() {
        float r = length(vPlace.xz), along = log(r);
        float turnA = atan(vPlace.z, vPlace.x), turnB = atan(-vPlace.z, -vPlace.x) + 3.14159265;
        float turn = fwidth(turnA) < fwidth(turnB) + 1e-5 ? turnA : turnB; // hides the seam
        vec2 at = onTile(turn, along);
        vec4 broad = texture2D(uTile, at);
        vec4 fine = texture2D(uTile, at * vec2(4, 2) + .37);
        float gap = distance(cameraPosition, vPlace);
        float near = uLow * smoothstep(14., 5., gap);
        float h = mix(broad.r, mix(broad.r, fine.r, .5), .3 + .7 * near);
        float slope = ((broad.g - .5) + (fine.g - .5) * (.6 + near)) * ${STEEP}. / TAU;

        vec3 away = vec3(vPlace.x, 0., vPlace.z) / r, side = vec3(-away.z, 0., away.x);
        vec3 big = normalize(vBig);
        vec3 n = normalize(big - side * slope * .03);
        vec3 view = normalize(cameraPosition - vPlace);
        float wave = swell(along, turn);

        float crest = smoothstep(.2, .72, h);
        vec3 eye = vec3(0), land = vec3(0); // each is worked out only while it can be seen

        // From above: light spills out of the pupil through the fibres and dies toward the rim.
        if (uLow < .9) {
          float fall = exp(-along * 1.5);
          float ruffle = .07 * sin(turn * 17. + .6) + .05 * sin(turn * 29. + 2.) + .03 * sin(turn * 61.);
          float ring = exp(-pow((along - .4 - ruffle) / .26, 2.));
          float body = .55 + .9 * (broad.b - .3);
          eye = mix(uNight, uDeep, .25 + .75 * crest * body);
          eye = mix(eye, uGreen, clamp(crest * body * (.22 + 1.0 * fall), 0., 1.));
          eye = mix(eye, uLight, clamp(pow(crest, 2.4) * (ring * .8 + fall * .22), 0., 1.));
          eye = mix(eye, uRose, clamp(ring * smoothstep(.45, .1, h) * .5 + pow(crest, 3.) * fall * .3 * smoothstep(.62, .3, broad.b), 0., 1.));
          eye *= .66 + .5 * dot(n, normalize(vec3(-.5, .6, -.62)));
          eye *= .86 + .24 * wave * smoothstep(.0, .5, along);
          eye *= smoothstep(.0, .22, along);
          eye *= 1. - .72 * smoothstep(.7, 1.45, along);
        }

        // From the ground: silk hills with the light behind them.
        if (uLow > .1) {
          vec3 sun = normalize(vec3(0, 2.2, 0) - vPlace);
          float toward = pow(max(dot(-view, normalize(vec3(-cameraPosition.x, 0., -cameraPosition.z))), 0.), 5.);
          vec3 glow = mix(mix(uDeep, uGreen, .6), mix(uRose, uLight, .25), toward);
          float lit = pow(.5 + .5 * dot(n, sun), 2.4), top = smoothstep(.42, .78, broad.b);
          land = mix(uNight, uDeep, .35 + .65 * max(n.y, 0.) * (.4 + .6 * h));
          land = mix(land, uGreen, clamp(lit * (.2 + .8 * h) * 1.05 + top * .2 * h, 0., 1.)) * mix(.55, 1., smoothstep(.3, .6, broad.b));
          land += glow * pow(1. - max(dot(big, view), 0.), 3.) * (.16 + .5 * h) * .62;
          land += mix(uGreen, uRose, .5 + .5 * toward) * top * pow(crest, 2.) * toward * .3;
          land *= .92 + .12 * wave;
          land = mix(land, uNight, .62 * smoothstep(12.5, 4., gap)); // calm under the messages
          vec3 haze = mix(mix(uDeep, uGreen, .24), mix(uRose, uLight, .3), toward * .85);
          land = mix(land, haze, 1. - exp(-pow(max(gap - 9., 0.) / 30., 1.1)));
        }

        vec3 c = mix(eye, land, smoothstep(0.1, .9, uLow));
        float pulse = uPulse < 0. ? 0. : exp(-pow((along + .7 - uPulse * SPAN * 1.2) / .3, 2.)) * (1. - uPulse);
        c += mix(uGreen, uLight, crest) * pulse * (.2 + crest) * .8;
        gl_FragColor = vec4(finish(c), 1.);
      }`
  }))
  field.frustumCulled = false

  const sky = new Mesh(new SphereGeometry(200, 48, 32), new ShaderMaterial({
    uniforms: shared, side: BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.); }',
    fragmentShader: /* glsl */`
      varying vec3 vWay;
      uniform sampler2D uTile;
      ${PAINT}
      const float TAU = 6.2831853;
      void main() {
        vec3 way = normalize(vWay);
        vec3 sun = normalize(vec3(0, .8, 0) - cameraPosition);
        float up = max(way.y, 0.), toward = max(dot(way, sun), 0.);
        float glow = pow(toward, 6.);
        vec3 c = mix(mix(uDeep, uGreen, .2), mix(uRose, uLight, .3), glow * .9);
        c = mix(c, mix(uDeep, uGreen, .05), smoothstep(0., .16, up) * (1. - glow * .6));
        c = mix(c, uNight, smoothstep(.02, .42, up) * (1. - glow * .5));
        // The same fibres, high up, as thin cloud streaming away from the light.
        vec2 p = way.xz / (up + .035) * 1.1 + cameraPosition.xz * .12;
        vec2 from = p - vec2(0, -26);
        float along = log(length(from) + .001), turn = atan(from.y, from.x);
        vec2 at = vec2(turn / TAU * 2., along * .42 - uTime * .0035);
        float cloud = textureLod(uTile, at, 5.).r * .6 + textureLod(uTile, at * vec2(2, 2) + .2, 4.).r * .4;
        cloud = smoothstep(.34, .62, cloud) * smoothstep(.0, .1, up) * smoothstep(1., .25, up);
        c = mix(c, mix(mix(uDeep, uGreen, .55), mix(uRose, uLight, .45), clamp(glow * 1.6 + .12, 0., 1.)), cloud * (.16 + glow * .5));
        c += mix(uRose, uLight, .5) * (pow(toward, 260.) * .5 + pow(toward, 50.) * .3);
        gl_FragColor = vec4(finish(c), 1.);
      }`
  }))

  const pupil = new Mesh(new IcosahedronGeometry(1.03, 24), new ShaderMaterial({
    uniforms: shared, transparent: true,
    vertexShader: 'varying vec3 vN, vP; void main() { vN = normal; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */`
      varying vec3 vN, vP;
      ${PAINT}
      uniform float uLow;
      void main() {
        vec3 view = normalize(cameraPosition - vP);
        float rim = 1. - max(dot(normalize(vN), view), 0.);
        vec3 c = uNight * .35 + mix(uGreen, uRose, uLow) * pow(rim, 3.5) * .9 + uLight * pow(rim, 9.) * uLow;
        // Its edge melts into the fibres from above, and is only smoothed from the ground.
        float face = 1. - rim;
        gl_FragColor = vec4(finish(c), mix(smoothstep(0., .5, face), smoothstep(0., fwidth(face), face), uLow));
      }`
  }))

  const count = 700
  const seeds = new Float32Array(count * 3).map(() => Math.random())
  const dust = new Points(new BufferGeometry().setAttribute('position', new BufferAttribute(seeds, 3)), new ShaderMaterial({
    uniforms: { ...shared, uSize: { value: 1 } }, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: /* glsl */`
      uniform float uTime, uSize, uLow;
      varying float vShow;
      void main() {
        float life = fract(position.x + uTime * (.008 + .012 * position.y));
        float r = exp(life * 3.1) * 1.05, turn = position.z * 6.2831853 + .12 * sin(uTime * .2 + position.x * 30.);
        vec3 p = vec3(cos(turn) * r, (.05 + position.y * .3) * r * (1. + .3 * sin(uTime * .3 + position.x * 40.)), sin(turn) * r);
        vec4 seen = viewMatrix * vec4(p, 1.);
        vShow = smoothstep(0., .12, life) * smoothstep(1., .7, life) * (.35 + .65 * position.y);
        gl_Position = projectionMatrix * seen;
        gl_PointSize = min(uSize * (.012 + .02 * position.y * position.y) / -seen.z * (1. + r * .1), uSize * .03);
      }`,
    fragmentShader: /* glsl */`
      varying float vShow;
      uniform vec3 uLight, uRose;
      uniform float uLow;
      void main() {
        float d = length(gl_PointCoord - .5) * 2.;
        gl_FragColor = vec4(mix(uLight, uRose, uLow * .5) * smoothstep(1., .1, d) * vShow * .55, 1.);
      }`
  }))
  dust.frustumCulled = false
  sky.renderOrder = 1 // after the field, so what the field hides is never painted
  pupil.renderOrder = dust.renderOrder = 2
  scene.add(field, sky, pupil, dust)

  // ---------------------------------------------------------------- movement

  const now = { low: 0, mood: 1, lookX: 0, lookY: 0, x: .5, y: .2 }
  const goal = { ...now }
  const lead = { ...now } // runs ahead of `now`, so that everything sets off as gently as it arrives
  let eye = { x: 0, y: 0, size: 1 } // where the pupil sits on screen when seen from above, in pixels
  let width = 1, height = 1, ratio = 1, detail = 1, last = 0, pulseAt = -1, frame = 0, ready = false, stopped = false

  const between = (a, b, t) => a + (b - a) * t
  const ease = t => t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2
  const target = new Vector3()

  /** A falling arc: straight down on the eye, then out and over the field to a seat near the ground. */
  function aim() {
    const t = ease(now.low), wide = width > height
    const near = height / 2 / Math.tan(camera.fov * Math.PI / 360) / (eye.size / 2)
    const angle = between(Math.PI / 2 - .0001, .115, t), far = between(near, wide ? 13 : 16, t)
    camera.position.set(now.lookX * between(.4, 1.1, t), Math.sin(angle) * far + now.lookY * .25 * t, Math.cos(angle) * far + now.lookY * .4 * (1 - t))
    camera.up.set(0, t, t - 1).normalize()
    camera.lookAt(target.set(0, .9 * t, 0))
    camera.setViewOffset(width, height, width / 2 - between(eye.x, now.x * width, t), height / 2 - between(eye.y, now.y * height, t), width, height)
    shared.uLow.value = t
  }

  function draw(step) {
    if (!ready) return
    now.low += Math.sign(goal.low - now.low) * Math.min(Math.abs(goal.low - now.low), step / 2.4)
    for (const key of ['mood', 'lookX', 'lookY', 'x', 'y']) {
      const share = 1 - Math.exp(-step * 3.6)
      lead[key] += (goal[key] - lead[key]) * share
      now[key] += (lead[key] - now[key]) * share
    }
    if (pulseAt >= 0 && (pulseAt += step / 2.4) > 1) pulseAt = -1
    shared.uTime.value += step * between(.3, 1, now.mood)
    shared.uMood.value = now.mood
    shared.uPulse.value = pulseAt
    aim()
    renderer.render(scene, camera)
    onPicture?.(canvas)
  }

  function resize() {
    if (!canvas.clientWidth || !ready) return
    width = canvas.clientWidth
    height = canvas.clientHeight
    camera.aspect = width / height
    ratio = Math.min(devicePixelRatio, 1.5, Math.sqrt(PIXELS / width / height)) * detail
    renderer.setPixelRatio(ratio)
    renderer.setSize(width, height, false)
    dust.material.uniforms.uSize.value = height * ratio
    draw(0)
  }

  // The water moves slowly, so twenty-four pictures a second are plenty until something travels.
  let slow = 0, seen = 0
  function loop(time) {
    frame = requestAnimationFrame(loop)
    const busy = now.low !== goal.low || pulseAt >= 0 || ['mood', 'lookX', 'lookY', 'x', 'y'].some(key => Math.abs(goal[key] - now[key]) > .004)
    const gap = time - last
    if (!busy && gap < 40) return
    last = time
    draw(Math.min(gap / 1000, .05))
    // A computer that cannot keep up gets a softer picture, not a slower one.
    if (gap < 200) { seen++; if (gap > (busy ? 24 : 60)) slow++ }
    if (seen === 60) {
      if (slow > 30 && detail > .5) { detail *= .8; resize() }
      seen = slow = 0
    }
  }

  const watch = new ResizeObserver(resize)
  watch.observe(canvas)
  Promise.all([tile.prepare(), renderer.compileAsync(scene, camera)]).then(() => {
    if (stopped) return
    ready = true
    tile.draw()
    resize()
    canvas.dataset.lit = ''
    if (!still) frame = requestAnimationFrame(loop)
  })

  return {
    /** low: 0 above the eye, 1 down on the field. mood: 1 connected, 0 not. x, y: where the pupil stands on the horizon. */
    go(next) {
      Object.assign(goal, next)
      if (still) { Object.assign(now, goal); Object.assign(lead, goal); draw(0) }
    },
    /** Puts the eye behind something on the page: its middle and width, in pixels. */
    hold(spot) { eye = spot; if (still) draw(0) },
    look(x, y) { goal.lookX = x; goal.lookY = y },
    pulse() { if (!still && pulseAt < 0) pulseAt = 0 }, // a wave on its way is never cut off
    stop() { stopped = true; cancelAnimationFrame(frame); watch.disconnect(); renderer.dispose() }
  }
}
