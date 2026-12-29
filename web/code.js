// Draws a QR code as drops of ink that flow into each other. Every change travels from the middle outward,
// like the waves behind it. At rest it is plain dark on light, so any phone can read it.
import { DataTexture, Mesh, OrthographicCamera, PlaneGeometry, RGFormat, Scene, ShaderMaterial, Vector2, WebGLRenderer } from 'three'

/** `share`: how much of the round plate's width the code takes. */
export function createCode(canvas, { share, still }) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false, preserveDrawingBuffer: true })
  renderer.debug.checkShaderErrors = import.meta.env.DEV
  const uniforms = {
    uGrid: { value: null }, uSize: { value: 57 }, uShare: { value: share }, uTime: { value: 0 }, uLook: { value: new Vector2() },
    uMix: { value: 1 }, uGather: { value: 1 }, uFade: { value: 0 }, uWave: { value: still ? 0 : 1 }
  }
  const material = new ShaderMaterial({
    uniforms, transparent: true, depthTest: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = vec2(uv.x, 1. - uv.y); gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      uniform sampler2D uGrid;
      uniform float uSize, uShare, uTime, uMix, uGather, uFade, uWave;
      uniform vec2 uLook;
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float join(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
      float box(vec2 p, float half_, float r) { vec2 q = abs(p) - half_ + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
      bool corner(vec2 c) { return (c.x < 7. && c.y < 7.) || (c.x >= uSize - 7. && c.y < 7.) || (c.x < 7. && c.y >= uSize - 7.); }

      // How full a drop is, 0 to 1.
      float drop(vec2 c) {
        float away = length(c + .5 - uSize * .5);
        float swell = sin(away * .42 - uTime * 1.7) * uWave;
        float turn = smoothstep(0., .3, uMix * 1.3 - away / uSize);
        if (c.x < 0. || c.y < 0. || c.x >= uSize || c.y >= uSize) return 0.;
        if (corner(c) || away < 5.4) return 0.;
        vec2 was = texture2D(uGrid, (c + .5) / uSize).rg;
        return mix(was.r, was.g, turn) * (.955 + .045 * swell);
      }
      void main() {
        float middle = uSize * .5;
        vec2 p = (vUv - .5) / uShare * uSize, still = p + middle;
        float far = length(p), twist = uGather * uGather * 2.2 * exp(-far / uSize);
        p = mat2(cos(twist), -sin(twist), sin(twist), cos(twist)) * p / max(1. - uGather, .001);
        p += middle;
        vec2 c = floor(p), f = p - c - .5;

        float d = 1e3, here = drop(c);
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 o = vec2(x, y);
          float full = drop(c + o);
          if (full > .02) d = join(d, length(f - o) - .49 * full, .16);
        }
        if (here > .02) {
          for (int i = 0; i < 4; i++) {
            vec2 o = i == 0 ? vec2(1, 0) : i == 1 ? vec2(-1, 0) : i == 2 ? vec2(0, 1) : vec2(0, -1);
            float next = min(drop(c + o), here);
            if (next > .5) d = join(d, length(f - o * clamp(dot(f, o), 0., 1.)) - .45 * next, .1);
          }
        }
        // The three corners are eyes, and they watch the pointer.
        for (int i = 0; i < 3; i++) {
          vec2 q = p - vec2(i == 1 ? uSize - 3.5 : 3.5, i == 2 ? uSize - 3.5 : 3.5);
          float open = smoothstep(0., .3, uMix * 1.3 - .62);
          float ring = max(box(q, 3.5, 2.35), -box(q, 2.5, 1.5));
          d = min(d, min(ring, box(q - uLook * .3, 1.5, 1.25)) + (1. - open) * 4.);
        }
        float soft = fwidth(p.x) * .75, soft0 = fwidth(still.x) * .75;
        float ink = smoothstep(soft, -soft, d);

        // Past the code, faint drops carry the wave out to the glass. With no code to show, they take the whole plate.
        vec2 at = floor(still), e = abs(still - middle) - middle;
        float away = length(at + .5 - middle), outside = max(e.x, e.y), gone = far / uSize * uShare * 2.;
        float ripple = .5 + .5 * sin(away * mix(.42, .34, uGather) - uTime * mix(1.7, 3.4, uGather));
        float room = mix(smoothstep(3.9, 4.1, outside) * step(.42, hash(at)), smoothstep(6., 9., away) * step(.12, hash(at)), step(.5, uGather));
        float size = mix(.16 + .26 * ripple, .06 + .42 * ripple * ripple * ripple, uGather);
        float faint = room * smoothstep(.97, .9, gone) * uWave * (1. - uFade) * abs(uGather * 2. - 1.);
        faint *= smoothstep(soft0, -soft0, length(still - at - .5) - size) * max(uGather, smoothstep(0., .3, uMix * 1.3 - .7));

        float sheen = smoothstep(.0, 1., .5 + .5 * sin((p.x + p.y) / uSize * 3.4 - uTime * .5));
        vec3 dark = mix(vec3(.008, .09, .075), vec3(.02, .29, .2), sheen * uWave);
        float gather = 1. - smoothstep(.72, 1., uGather);
        float strength = ink * (1. - uFade * .86) * gather;
        vec3 colour = mix(mix(vec3(.72, .92, .8), vec3(.15, .7, .4), uGather * ripple), dark, step(.001, strength));
        float alpha = max(strength, faint * .8);
        gl_FragColor = vec4(colour * alpha, alpha);
      }`
  })
  material.premultipliedAlpha = true
  const scene = new Scene().add(new Mesh(new PlaneGeometry(2, 2), material))
  const camera = new OrthographicCamera()

  let shown = '', cells, frame = 0, ready = false, stopped = false, last = 0, goals = { uGather: 1, uFade: 0 }

  function show({ size, rows }) {
    if (rows.join('') === shown) return
    shown = rows.join('')
    const next = new Uint8Array(size * size * 2)
    for (let i = 0; i < size * size; i++) {
      next[i * 2] = cells?.length === next.length ? cells[i * 2 + 1] : 0
      next[i * 2 + 1] = shown[i] === '1' ? 255 : 0
    }
    cells = next
    uniforms.uGrid.value?.dispose()
    uniforms.uGrid.value = Object.assign(new DataTexture(cells, size, size, RGFormat), { needsUpdate: true, unpackAlignment: 1 })
    uniforms.uSize.value = size
    uniforms.uMix.value = still ? 1 : 0
    if (still) draw(0)
  }

  function draw(step) {
    if (!ready) return
    uniforms.uTime.value += step
    uniforms.uMix.value = Math.min(1, uniforms.uMix.value + step / 1.5)
    for (const [name, goal] of Object.entries(goals)) {
      const { [name]: it } = uniforms
      it.value = still ? goal : it.value + (goal - it.value) * (1 - Math.exp(-step * 3.4))
    }
    renderer.render(scene, camera)
  }
  const loop = time => {
    frame = requestAnimationFrame(loop)
    if (uniforms.uMix.value === 1 && time - last < 30) return
    draw(Math.min((time - last) / 1000, .05))
    last = time
  }
  const watch = new ResizeObserver(() => {
    if (!canvas.clientWidth) return
    renderer.setPixelRatio(Math.min(Math.max(devicePixelRatio, 1.5), 2))
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
    draw(0)
  })
  renderer.compileAsync(scene, camera).then(() => {
    if (stopped) return
    ready = true
    watch.observe(canvas)
    if (!still) frame = requestAnimationFrame(loop)
  })

  return {
    show,
    /** gather: the drops run into the middle. fade: the code can no longer be used. */
    set({ gather, fade }) { goals = { uGather: gather ? 1 : 0, uFade: fade ? 1 : 0 }; if (still) draw(0) },
    look(x, y) { if (!still) uniforms.uLook.value.set(x, y) },
    stop() { stopped = true; cancelAnimationFrame(frame); watch.disconnect(); renderer.dispose() }
  }
}
