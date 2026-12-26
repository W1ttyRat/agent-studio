// Draws the office in 3D with plain WebGL2: rooms, desks, people, sunlight with shadows and the glow of screens.
const TAU = Math.PI * 2
const V3 = {
  sub: (a, b) => a.map((v, i) => v - b[i]), dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: a => { const l = Math.hypot(...a); return a.map(v => v / l) },
}
const hex = h => [1, 3, 5].map(i => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2)

const LOOKS = [['#7d8f96', 2, '#2f5d7c'], ['#b58a5c', 1, '#a4503a'], ['#a87c50', 1, '#6b5a8c'], ['#6f8a7c', 2, '#3f7a56'], ['#a89a86', 2, '#9a4a6b'], ['#8f7a5e', 1, '#3d6d73'], ['#8a8494', 2, '#7a5a2c'], ['#b08d66', 1, '#4a5a86']]
const DECOR = ['servers', 'easel', 'game', 'screen', 'board']
// Two departments side by side, an odd last one across the whole house, then the orchestrator and the owner's desk.
export function plan(departments, second) {
  const rows = Math.ceil(departments.length / 2), end = rows * 5.2, depth = end + 3.8
  const rooms = departments.map(({ key, decor }, i) => {
    const wide = i % 2 === 0 && i === departments.length - 1, [floor, kind, shirt] = LOOKS[i % LOOKS.length]
    return { key, x: i % 2 * 6.4, z: (i >> 1) * 5.2, w: wide ? 12.8 : 6.4, d: 5.2, floor, kind, shirt, decor: decor || DECOR[i % DECOR.length] }
  })
  rooms.push({ key: 'orchestrator', x: 0, z: end, w: 6.4, d: 3.8, floor: '#8c6a4a', kind: 1, shirt: '#26343a' }, { key: 'desk', x: 6.4, z: end, w: 6.4, d: 3.8, floor: '#8a5a48', kind: 2 })
  if (second) rooms.push({ key: 'office2', x: 14.6, z: 0, w: 4.8, d: depth, floor: '#9c8f7a', kind: 1, shirt: '#8a6d1f' })
  return { rooms, rows, end, depth, width: second ? 19.4 : 12.8, second }
}
export function seat(room, i) {
  const cols = room.key === 'office2' ? 2 : 3
  return room.key === 'orchestrator' ? [room.x + 3.2, room.z + 2.2]
    : [room.x + 1.25 + (i % cols) * (cols === 2 ? 2.25 : 1.95), room.z + 1.95 + Math.floor(i / cols) * (cols === 2 ? 2.9 : 2.2)]
}

function meshes() {
  const box = [], cyl = [], sph = []
  const quad = (out, a, b, c, d, n) => { for (const p of [a, b, c, a, c, d]) out.push(...p, ...(typeof n === 'function' ? n(p) : n)) }
  for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
    const n = [0, 0, 0]; n[ax] = s
    const at = (u, v) => { const p = [0, 0, 0]; p[ax] = s / 2; p[(ax + 1) % 3] = u / 2 * s; p[(ax + 2) % 3] = v / 2; return p }
    quad(box, at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), n)
  }
  const N = 20, ring = (i, y, r = 0.5) => [Math.cos(i / N * TAU) * r, y, Math.sin(i / N * TAU) * r]
  for (let i = 0; i < N; i++) {
    quad(cyl, ring(i + 1, -0.5), ring(i, -0.5), ring(i, 0.5, 0.42), ring(i + 1, 0.5, 0.42), p => V3.norm([p[0], 0.08, p[2]]))
    quad(cyl, [0, 0.5, 0], ring(i + 1, 0.5, 0.42), ring(i, 0.5, 0.42), [0, 0.5, 0], [0, 1, 0])
  }
  for (let j = 0; j < 12; j++) for (let i = 0; i < N; i++) {
    const p = (a, b) => { const t = b / 12 * Math.PI, f = a / N * TAU; return [Math.sin(t) * Math.cos(f) / 2, Math.cos(t) / 2, Math.sin(t) * Math.sin(f) / 2] }
    quad(sph, p(i + 1, j), p(i, j), p(i, j + 1), p(i + 1, j + 1), q => V3.norm(q))
  }
  return { box, cyl, sph }
}

const VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n;
layout(location=2) in vec4 pos; layout(location=3) in vec4 size; layout(location=4) in vec4 color;
uniform mat4 cam, sun; out vec3 w, nn, local; out vec4 c, sp; flat out float kind;
void main(){
  float s=sin(pos.w), k=cos(pos.w); mat3 r=mat3(k,0,-s, 0,1,0, s,0,k);
  w=r*(p*size.xyz)+pos.xyz; nn=r*normalize(n/size.xyz); c=color; kind=size.w; local=p;
  sp=sun*vec4(w+nn*.03,1.); gl_Position=cam*vec4(w,1.);
}`
const FS = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 w, nn, local; in vec4 c, sp; flat in float kind; out vec4 o;
uniform sampler2DShadow shade; uniform vec3 toSun, eye; uniform vec4 lampPos[24]; uniform vec3 lampColor[24]; uniform int lamps;
float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5); }
void main(){
  vec3 n=normalize(nn), a=c.rgb;
  if(kind>.5&&kind<1.5){ vec2 q=vec2(w.x*3.2,w.z); float row=floor(q.x); q.y=q.y*.55+hash(vec2(row,3.)); vec2 id=vec2(row,floor(q.y));
    a*=.84+.3*hash(id)+.05*sin(w.z*34.+hash(id)*9.+sin(w.x*21.)); vec2 e=min(fract(q),1.-fract(q)); a*=mix(.62,1.,smoothstep(0.,.05,min(e.x,e.y*3.))); }
  else if(kind>1.5) a*=.88+.22*hash(floor(w.xz*28.));
  vec3 s=sp.xyz/sp.w*.5+.5; float lit=0.;
  for(int x=-2;x<=2;x++) for(int y=-2;y<=2;y++) lit+=texture(shade,vec3(s.xy+vec2(x,y)*.00075,s.z-.0012));
  lit/=25.;
  float d=max(dot(n,toSun),0.)*lit;
  vec3 light=vec3(3.1,2.65,2.05)*d+mix(vec3(.30,.27,.25),vec3(.62,.72,.84),n.y*.5+.5)*.8;
  light*=mix(.62,1.,smoothstep(0.,.55,w.y+max(n.y,0.)*.6));
  for(int i=0;i<lamps;i++){ vec3 l=lampPos[i].xyz-w; float r=dot(l,l); light+=lampColor[i]*(max(dot(n,normalize(l)),0.)*.8+.2)/(1.+r*5.); }
  vec3 h=normalize(toSun+normalize(eye)); vec3 col=a*light*.62+pow(max(dot(n,h),0.),40.)*lit*.10;
  col=mix(col,c.rgb*1.6,c.a); col=(col*(2.51*col+.03))/(col*(2.43*col+.59)+.14);
  o=vec4(pow(clamp(col,0.,1.),vec3(1./2.2)),1.);
}`

export function createOffice(canvas, house, onFrame) {
  const g = canvas.getContext('webgl2', { antialias: true, alpha: true })
  if (!g) return null
  const program = (vs, fs) => {
    const p = g.createProgram()
    for (const [type, src] of [[g.VERTEX_SHADER, vs], [g.FRAGMENT_SHADER, fs]]) {
      const s = g.createShader(type); g.shaderSource(s, src); g.compileShader(s)
      if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s))
      g.attachShader(p, s)
    }
    g.linkProgram(p); return p
  }
  const main = program(VS, FS), depth = program(VS, '#version 300 es\nprecision highp float; void main(){}')
  const loc = (p, n) => g.getUniformLocation(p, n)
  const parts = Object.fromEntries(Object.entries(meshes()).map(([name, data]) => {
    const vao = g.createVertexArray(), inst = g.createBuffer(), v = g.createBuffer()
    g.bindVertexArray(vao); g.bindBuffer(g.ARRAY_BUFFER, v); g.bufferData(g.ARRAY_BUFFER, new Float32Array(data), g.STATIC_DRAW)
    for (const i of [0, 1]) { g.enableVertexAttribArray(i); g.vertexAttribPointer(i, 3, g.FLOAT, false, 24, i * 12) }
    g.bindBuffer(g.ARRAY_BUFFER, inst)
    for (const i of [2, 3, 4]) { g.enableVertexAttribArray(i); g.vertexAttribPointer(i, 4, g.FLOAT, false, 48, (i - 2) * 16); g.vertexAttribDivisor(i, 1) }
    return [name, { vao, inst, count: data.length / 6, list: [] }]
  }))
  const SIZE = 2048, map = g.createTexture(), fb = g.createFramebuffer()
  g.bindTexture(g.TEXTURE_2D, map); g.texStorage2D(g.TEXTURE_2D, 1, g.DEPTH_COMPONENT24, SIZE, SIZE)
  for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_COMPARE_MODE, g.COMPARE_REF_TO_TEXTURE], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v)
  g.bindFramebuffer(g.FRAMEBUFFER, fb); g.framebufferTexture2D(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.TEXTURE_2D, map, 0)

  const { rooms, rows, end, depth: D, width: W, second } = house, CENTER = [W / 2, 0, D / 2], REACH = Math.hypot(W, D) / 2 + 1.5
  function view(dir, sx, sy, ox = 0, oy = 0) { // orthographic camera that looks along -dir at the centre
    const z = V3.norm(dir), x = V3.norm(V3.cross([0, 1, 0], z)), y = V3.cross(z, x), far = 60
    const row = (a, s, o) => [a[0] * s, a[1] * s, a[2] * s, -V3.dot(a, CENTER) * s + o]
    const r = [row(x, sx, ox), row(y, sy, oy), row(z, -1 / far, 0), [0, 0, 0, 1]]
    return [0, 1, 2, 3].flatMap(c => r.map(q => q[c]))
  }
  const SUN = V3.norm([-0.62, 1.05, 0.42]), EYE = V3.norm([0.34, 1.12, 1])
  const sun = view(SUN, 1 / REACH, 1 / REACH)
  let cam, scene = { agents: [], papers: 0, orchestrator: false }, lamps = []

  const put = (part, x, y, z, sx, sy, sz, color, o = {}) => parts[part].list.push(x, y, z, o.turn || 0, sx, sy, sz, o.kind || 0, ...hex(color), o.glow || 0)
  const box = (...a) => put('box', ...a), cyl = (...a) => put('cyl', ...a), ball = (...a) => put('sph', ...a)
  const glow = (x, y, z, color, power) => { if (lamps.length < 24) lamps.push({ p: [x, y, z], c: hex(color).map(v => v * power) }) }

  const plant = (x, z, s = 1) => {
    cyl(x, 0.2 * s, z, 0.42 * s, -0.4 * s, 0.42 * s, '#d8d2c6')
    for (let i = 0; i < 7; i++) ball(x + Math.cos(i * 2.4) * 0.19 * s, (0.58 + i * 0.085) * s, z + Math.sin(i * 2.4) * 0.19 * s, 0.34 * s, 0.3 * s, 0.34 * s, ['#3f6b42', '#55824c', '#2f5638'][i % 3])
  }
  function desk(x, z, w, on, state) {
    box(x, 0.72, z, w, 0.06, 0.72, '#d0a777')
    for (const s of [-1, 1]) box(x + s * (w / 2 - 0.05), 0.35, z, 0.05, 0.7, 0.62, '#39454a')
    box(x, 1.08, z - 0.2, 0.78, 0.48, 0.04, '#20282b'); box(x, 0.8, z - 0.22, 0.08, 0.14, 0.05, '#20282b'); box(x, 0.76, z - 0.2, 0.3, 0.02, 0.2, '#20282b')
    const color = state === 'owner' ? '#f0a63c' : state === 'failed' ? '#d9543f' : '#8fd0e0'
    box(x, 1.08, z - 0.176, 0.71, 0.41, 0.01, on ? color : '#3a474c', { glow: on ? 0.75 : 0 })
    if (on) {
      for (let i = 0; i < 4; i++) box(x - 0.2 + (i % 2) * 0.07, 1.2 - i * 0.08, z - 0.168, 0.22 + (i * 7 % 3) * 0.05, 0.025, 0.006, '#ffffff', { glow: 0.8 })
      glow(x, 1.05, z + 0.12, color, 1.5)
    }
    box(x - 0.02, 0.765, z + 0.14, 0.46, 0.02, 0.15, '#e9ebe8'); box(x + 0.33, 0.765, z + 0.15, 0.07, 0.025, 0.11, '#e9ebe8')
    cyl(x - w / 2 + 0.18, 0.81, z + 0.12, 0.1, 0.12, 0.1, '#c8543d')
  }
  function person(x, z, id, shirt, state, time) {
    const busy = ['working', 'in_studio'].includes(state), wave = busy ? Math.sin(time * 9 + id) * 0.025 : 0, breathe = Math.sin(time * 1.6 + id) * 0.008
    const skin = ['#e3b08f', '#b67c58', '#80543a', '#f0c8a8'][id % 4], hair = ['#2b2320', '#5b3a24', '#a8753d', '#1c1c20', '#74706c'][id % 5]
    const lean = state === 'idle' ? 0.12 : 0
    cyl(x, 0.24, z + 0.1, 0.08, 0.46, 0.08, '#39454a'); cyl(x, 0.03, z + 0.1, 0.5, 0.05, 0.5, '#39454a')
    box(x, 0.48, z + 0.1, 0.5, 0.08, 0.48, '#2c363a'); box(x, 0.8, z + 0.36 + lean * 0.4, 0.46, 0.5, 0.06, '#2c363a')
    for (const s of [-1, 1]) {
      box(x + s * 0.11, 0.56, z - 0.06, 0.15, 0.14, 0.44, '#34404e'); box(x + s * 0.11, 0.28, z - 0.24, 0.13, 0.48, 0.14, '#34404e')
      if (state === 'owner' && s === 1) { cyl(x + 0.25, 1.32, z + 0.08, 0.1, 0.44, 0.1, shirt); ball(x + 0.25, 1.58, z + 0.08, 0.12, 0.13, 0.12, skin) }
      else { box(x + s * 0.23, 0.86, z - 0.04 + lean, 0.1, 0.12, 0.36, shirt); ball(x + s * 0.18, 0.84 + wave * s, z - 0.25 + lean, 0.1, 0.08, 0.12, skin) }
    }
    cyl(x, 0.86 + breathe, z + 0.1 + lean, 0.42, 0.52, 0.3, shirt); ball(x, 1.1 + breathe, z + 0.1 + lean, 0.38, 0.16, 0.27, shirt)
    ball(x, 1.32 + breathe, z + 0.08 + lean, 0.27, 0.31, 0.28, skin); ball(x, 1.375 + breathe, z + 0.115 + lean, 0.3, 0.27, 0.29, hair)
  }
  function decorate(r) { // what a department works with stands at the right or in the front of its room
    const X = r.x + r.w, Z = r.z
    if (r.key !== 'office2' && r.d === 5.2) plant(X - 0.55, Z + 0.6, 1)
    if (r.decor === 'servers') {
      box(r.x + 0.4, 0.55, Z + 4.3, 0.5, 1.1, 1.1, '#283236')
      for (let i = 0; i < 8; i++) box(r.x + 0.66, 0.24 + (i % 4) * 0.22, Z + 4 + (i >> 2) * 0.55, 0.01, 0.04, 0.2, i % 3 ? '#6fd0a0' : '#f0a63c', { glow: 0.8 })
    } else if (r.decor === 'easel') {
      const x = X - 0.65, z = Z + 4.35
      for (const s of [-1, 1]) box(x + s * 0.28, 0.6, z, 0.05, 1.2, 0.05, '#8d6a43', { turn: -0.5 })
      box(x - 0.03, 0.95, z + 0.07, 0.85, 0.65, 0.04, '#f2eee4', { turn: -0.5 }); box(x - 0.05, 0.86, z + 0.11, 0.72, 0.28, 0.03, '#53708a', { turn: -0.5 }); box(x - 0.09, 1.02, z + 0.12, 0.3, 0.2, 0.03, '#d98b4a', { turn: -0.5 })
    } else if (r.decor === 'game') {
      cyl(X - 0.85, 0.36, Z + 4.4, 0.95, -0.72, 0.95, '#c79a68')
      for (let i = 0; i < 6; i++) box(X - 0.85 + Math.cos(i) * 0.26, 0.79, Z + 4.4 + Math.sin(i) * 0.26, 0.1, 0.13, 0.1, ['#c8543d', '#2f5d7c', '#e8c25a'][i % 3])
    } else if (r.decor === 'screen') {
      box(X - 0.12, 0.95, Z + 3.2, 0.05, 0.75, 1.3, '#20282b'); box(X - 0.16, 0.95, Z + 3.2, 0.01, 0.66, 1.2, '#7ab3c4', { glow: 0.6 })
    } else if (r.decor === 'board') { // posters on a stand, and a meeting table where there is room
      const x = X - (r.w > 7 ? 3.2 : 1.5), z = Z + (r.w > 7 ? 0.9 : 4.4)
      for (const s of [-1, 1]) box(x + s * 0.95, 0.6, z, 0.06, 1.2, 0.06, '#39454a')
      box(x, 1, z, 1.96, 0.92, 0.05, '#c9a77a')
      for (let i = 0; i < 6; i++) box(x - 0.68 + (i % 3) * 0.66, 1.2 - (i >> 1 & 1) * 0.42 - (i > 3 ? 0.04 : 0), z + 0.035, [0.5, 0.36, 0.44][i % 3], [0.32, 0.28][i % 2], 0.01, ['#c8543d', '#f2eee4', '#2f5d7c', '#e8c25a', '#3f7a56', '#f2eee4'][i])
      if (r.w > 7) {
        box(x, 0.7, z + 2.2, 2.3, 0.07, 1.05, '#d0a777'); box(x, 0.34, z + 2.2, 1.5, 0.66, 0.12, '#39454a')
        for (const [i, k] of [[-0.6, -0.85], [0.6, -0.85], [-0.6, 0.85], [0.6, 0.85]]) { cyl(x + i, 0.22, z + 2.2 + k, 0.4, 0.44, 0.4, '#8a4d5c') }
        for (let i = 0; i < 3; i++) box(x - 0.6 + i * 0.55, 0.75, z + 2.15, 0.34, 0.015, 0.44, ['#fffaf0', '#e8c25a', '#fffaf0'][i], { turn: i * 0.3 - 0.2 })
      }
    }
  }
  function build(time) {
    for (const p of Object.values(parts)) p.list.length = 0
    lamps = []
    box(6.4, -0.16, D / 2, 13.3, 0.3, D + 0.5, '#59625f')
    if (second) { box(17, -0.16, D / 2, 5.3, 0.3, D + 0.5, '#59625f'); box(13.7, -0.2, end + 1.2, 1.6, 0.2, 1.6, '#8b928d', { kind: 2 }) }
    const wall = (x, z, w, d, h) => { box(x, h / 2, z, w, h, d, '#ece8df'); box(x, h + 0.015, z, w + 0.03, 0.03, d + 0.03, '#4d5653') }
    for (const r of rooms) {
      box(r.x + r.w / 2, 0, r.z + r.d / 2, r.w, 0.02, r.d, r.floor, { kind: r.kind })
      for (const a of scene.agents.filter(a => a.room === r.key)) {
        const [x, z] = seat(r, a.seat)
        desk(x, z - 0.55, 1.45, a.state !== 'idle', a.state); person(x, z + 0.05, a.id, r.shirt, a.state, time)
      }
      decorate(r)
    }
    wall(6.4, 0, 12.9, 0.12, 1.5); wall(0, D / 2, 0.12, D + 0.1, 1.5); wall(6.4, D, 12.9, 0.12, 0.35)
    if (second) {
      wall(17, 0, 4.9, 0.12, 1.5); wall(17, D, 4.9, 0.12, 0.35); wall(19.4, D / 2, 0.12, D + 0.1, 0.35)
      for (const [x, h] of [[12.8, 0.5], [14.6, 1.5]]) { wall(x, end / 2, 0.12, end, h); wall(x, D - 0.6, 0.12, 1.2, h) }
    } else wall(12.8, D / 2, 0.12, D + 0.1, 0.5)
    for (let i = 1; i <= rows; i++) { wall(2.3, i * 5.2, 4.6, 0.12, 0.8); wall(9.7, i * 5.2, 3.8, 0.12, 0.8); wall(12.6, i * 5.2, 0.4, 0.12, 0.8) }
    for (const r of rooms) if (r.x === 6.4) wall(6.4, r.z + (r.d === 5.2 ? 2 : 2.2), 0.12, r.d === 5.2 ? 3.8 : 3, 0.8)
    for (const x of second ? [1.6, 4.6, 8.2, 11.2, 17] : [1.6, 4.6, 8.2, 11.2]) { box(x, 0.98, 0.07, 1.7, 0.72, 0.03, '#cfe6ee', { glow: 0.55 }); box(x, 0.98, 0.09, 0.05, 0.72, 0.04, '#4d5653') }
    box(5.9, 0.4, end + 2.9, 0.5, 0.8, 1.2, '#7a5636'); for (let i = 0; i < 7; i++) box(5.75, 0.95, end + 2.45 + i * 0.13, 0.24, 0.3, 0.09, ['#a4503a', '#2f5d7c', '#d9c08a', '#3f7a56'][i % 4])
    // orchestrator
    const o = rooms.find(r => r.key === 'orchestrator'), [ox, oz] = seat(o, 0)
    box(ox, 0.012, oz, 4, 0.02, 2.4, '#b9aa8e', { kind: 2 }); desk(ox, oz - 0.55, 2.1, scene.orchestrator, 'working'); person(ox, oz + 0.05, 7, o.shirt, scene.orchestrator ? 'working' : 'idle', time)
    // your desk: one stack of paper for each review
    const d = rooms.find(r => r.key === 'desk'), dx = d.x + 3.2, dz = d.z + 1.9
    box(dx, 0.012, dz + 0.2, 4.4, 0.02, 2.5, '#5d3a30', { kind: 2 }); box(dx, 0.74, dz, 2.9, 0.09, 1.05, '#6d4528')
    for (const s of [-1, 1]) box(dx + s * 1.1, 0.35, dz, 0.55, 0.7, 0.9, '#5a3820')
    box(dx, 0.5, dz + 1, 0.62, 0.1, 0.58, '#3a2a24'); box(dx, 0.88, dz + 1.3, 0.62, 0.76, 0.09, '#3a2a24')
    for (let i = 0; i < Math.min(scene.papers, 8); i++) for (let k = 0; k < 4; k++) box(dx - 1.05 + (i % 4) * 0.46, 0.8 + k * 0.022 + (i >> 2) * 0.09, dz + 0.1, 0.3, 0.018, 0.4, k === 3 ? '#fffaf0' : '#e3dccb', { turn: (k * 7 % 5 - 2) * 0.05 })
    cyl(dx + 1.12, 0.8, dz - 0.2, 0.2, 0.04, 0.2, '#b08a3c'); cyl(dx + 1.12, 1, dz - 0.2, 0.04, 0.4, 0.04, '#b08a3c'); cyl(dx + 1.12, 1.26, dz - 0.2, 0.36, 0.2, 0.36, '#ffd79a', { glow: 0.7 }); glow(dx + 1.12, 1.05, dz, '#ffc476', 2)
    for (const [x, z, s] of [[0.65, end + 0.7, 1.1], [12.2, D - 0.7, 1.1], ...(second ? [[18.9, D - 0.6, 1.2], [15.1, D - 0.7, 0.9]] : [])]) plant(x, z, s)
  }

  function draw(time) {
    const ratio = Math.min(devicePixelRatio || 1, 2), w = Math.round(canvas.clientWidth * ratio), h = Math.round(canvas.clientHeight * ratio)
    if (!w || !h) return
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
    const flat = view(EYE, 1, 1), xs = [], ys = []
    for (const x of [-0.3, W + 0.3]) for (const y of [0, 1.9]) for (const z of [-0.3, D + 0.3]) { const [a, b] = project(flat, x, y, z); xs.push(a); ys.push(b) }
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
    const scale = Math.min(w / (x1 - x0), h / (y1 - y0)) * 1.94
    cam = view(EYE, scale / w, scale / h, -(x0 + x1) / 2 * scale / w, -(y0 + y1) / 2 * scale / h)
    build(time)
    for (const p of Object.values(parts)) { g.bindBuffer(g.ARRAY_BUFFER, p.inst); g.bufferData(g.ARRAY_BUFFER, new Float32Array(p.list), g.DYNAMIC_DRAW) }
    const paint = (prog, c) => {
      g.useProgram(prog); g.uniformMatrix4fv(loc(prog, 'cam'), false, c); g.uniformMatrix4fv(loc(prog, 'sun'), false, sun)
      if (prog === main) {
        g.uniform3fv(loc(prog, 'toSun'), SUN); g.uniform3fv(loc(prog, 'eye'), EYE); g.uniform1i(loc(prog, 'lamps'), lamps.length)
        if (lamps.length) { g.uniform4fv(loc(prog, 'lampPos'), lamps.flatMap(l => [...l.p, 1])); g.uniform3fv(loc(prog, 'lampColor'), lamps.flatMap(l => l.c)) }
      }
      for (const p of Object.values(parts)) { g.bindVertexArray(p.vao); g.drawArraysInstanced(g.TRIANGLES, 0, p.count, p.list.length / 12) }
    }
    g.enable(g.DEPTH_TEST)
    g.bindTexture(g.TEXTURE_2D, null); g.bindFramebuffer(g.FRAMEBUFFER, fb); g.viewport(0, 0, SIZE, SIZE); g.clear(g.DEPTH_BUFFER_BIT); paint(depth, sun)
    g.bindFramebuffer(g.FRAMEBUFFER, null); g.viewport(0, 0, w, h); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); g.bindTexture(g.TEXTURE_2D, map); paint(main, cam)
    onFrame?.()
  }
  const project = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13]]
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  let last = 0
  function loop(now) {
    requestAnimationFrame(loop)
    if (still.matches || now - last < 40) return
    last = now; draw(now / 1000)
  }
  requestAnimationFrame(loop)
  new ResizeObserver(() => draw(last / 1000)).observe(canvas)
  return {
    set(s) { scene = s; draw(last / 1000) },
    at(x, y, z) { if (!cam) return [0, 0]; const [a, b] = project(cam, x, y, z); return [(a + 1) / 2 * canvas.clientWidth, (1 - b) / 2 * canvas.clientHeight] },
  }
}
