import { LOOK } from '../look';

const num = (n: number) => n.toFixed(4);

// Mirrors scene/flow.ts
const FLOW = /* glsl */ `
uniform float uT, uStagger, uSwirl, uEaseOut;
// 1 inside the chosen months, or with no choice; faint outside
float period(float month, vec3 chosen) {
  float out_ = max(step(month, chosen.x - 0.5), step(chosen.y + 0.5, month));
  return 1.0 - chosen.z * out_ * ${num(1 - LOOK.periodDim)};
}
// at the start every point is in the middle, where their lights would add up to white: the scene raises this from faint
uniform float uLight;
vec3 flow(vec3 a, vec3 b, float seed) {
  float t = clamp(uT * (1.0 + uStagger) - seed * uStagger, 0.0, 1.0);
  float rest = (1.0 - t) * (1.0 - t) * (1.0 - t);
  float rise = pow(t, 1.5);
  float inOut = rise / (rise + rest);
  float e = uEaseOut > 0.5 ? 1.0 - pow(1.0 - t, 4.0) : inOut;
  vec3 p = mix(a, b, e);
  return p + sin(3.14159265 * e) * length(b - a) * uSwirl * vec3(sin(seed * 37.0), cos(seed * 53.0), sin(seed * 71.0));
}
`;

const POINT_VERTEX = /* glsl */ `
${FLOW}
attribute vec3 aFrom, aTo, aColor;
attribute float aSize, aAlpha, aSeed, aGroup, aCore, aMonth, aOnly;
uniform float uPx, uRefDist, uTime, uWobble, uFocus, uFocusAmt, uDim, uSizeMul, uAlphaMul, uSat, uCore, uDepth, uRim;
uniform float uOnly; // how far the map is narrowed to the points marked aOnly
uniform float uRest; // and how much light the others keep: none, or a little
uniform vec3 uPeriod; // first and last month chosen, and whether there is a choice
varying vec3 vColor;
varying float vAlpha;
void main() {
  float shown = 1.0 - uOnly * (1.0 - aOnly) * (1.0 - uRest);
  // points with no light (haze outside the cores, all outside the focus) are thrown away before they cost any pixels
  if (aAlpha <= 0.0 || shown < 0.002) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }
  vec3 p = flow(aFrom, aTo, aSeed);
  p += uWobble * vec3(sin(uTime * 0.41 + aSeed * 43.0), cos(uTime * 0.33 + aSeed * 91.0), sin(uTime * 0.29 + aSeed * 17.0));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  // size changes little with distance; far points mainly get dimmer
  float near = uRefDist / max(1.0, -mv.z);
  float other = step(0.5, abs(aGroup - uFocus));
  // the far side of a solid shape sinks into the dark
  float depth = clamp(1.0 - uDepth * (-mv.z - uRefDist) / 70.0, 0.22, 1.4);
  // on a globe, points near the silhouette are deeper in colour and brighter
  float rim = uRim > 0.001 ? uRim * pow(1.0 - abs(dot(normalize(normalMatrix * p), normalize(-mv.xyz))), 1.6) : 0.0;
  float core = aCore * uCore;
  vAlpha = aAlpha * uAlphaMul * uDim * depth * (1.0 + rim * 1.4) * (1.0 + core * ${num(LOOK.dust.coreBoost)}) * clamp(near * near, 0.4, 1.3) * (1.0 - uFocusAmt * other * ${num(1 - LOOK.focusDim)});
  vAlpha *= period(aMonth, uPeriod) * uLight * shown;
  vColor = pow(mix(aColor, vec3(1.0), core * ${num(LOOK.dust.coreWhiten)}), vec3(uSat * (1.0 + rim * 1.5)));
  gl_PointSize = aSize * uSizeMul * uPx * clamp(pow(near, 0.25), 0.82, 1.45);
  gl_Position = projectionMatrix * mv;
}
`;

export const NOTE_SHADER = {
  vertex: POINT_VERTEX,
  fragment: /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float r = d * ${num(LOOK.note.sprite)};
  float core = exp(-pow(r / ${num(LOOK.note.core)}, 2.0));
  float halo = exp(-pow(r / ${num(LOOK.note.halo)}, 2.0)) * ${num(LOOK.note.haloStrength)};
  vec3 hot = mix(vColor, vec3(1.0), ${num(LOOK.note.whiten)});
  vec3 c = hot * core + vColor * halo;
  gl_FragColor = vec4(c * vAlpha * smoothstep(0.5, 0.36, d), 1.0);
}
`,
};

export const DUST_SHADER = {
  vertex: POINT_VERTEX,
  fragment: /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(vColor * vAlpha * max(0.0, exp(-r * r * 3.0) - 0.0498), 1.0);
}
`,
};

export const HAZE_SHADER = {
  vertex: POINT_VERTEX,
  fragment: /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float g = max(0.0, exp(-r * r * 4.0) - 0.0183);
  gl_FragColor = vec4(vColor * vAlpha * g, 1.0);
}
`,
};

export const THREAD_SHADER = {
  // bend maths mirrors layout/curve.ts
  vertex: /* glsl */ `
${FLOW}
attribute vec3 aFromA, aToA, aFromB, aToB, aColor;
attribute vec4 aLine; // t along the thread, seed of note a, seed of note b, seed of the link
attribute vec2 aGroups, aMonths;
attribute float aOnly;
uniform float uOnly, uRest;
uniform vec3 uBend, uPeriod;
uniform float uPull, uWiggle, uCurl, uTime, uFocus, uFocusAmt, uDim, uAlphaMul, uPulse, uRefDist, uSat, uDepth, uLong;
vec3 curlField(vec3 p) {
  return vec3(
    sin(p.y * 0.11 + 2.0 * sin(p.z * 0.07)) + 0.45 * sin(p.z * 0.29 + p.x * 0.17),
    sin(p.z * 0.13 + 2.0 * sin(p.x * 0.061)) + 0.45 * sin(p.x * 0.31 + p.y * 0.19),
    sin(p.x * 0.09 + 2.0 * sin(p.y * 0.083)) + 0.45 * sin(p.y * 0.27 + p.z * 0.23));
}
varying vec3 vColor;
void main() {
  float shown = 1.0 - uOnly * (1.0 - aOnly) * (1.0 - uRest);
  if (shown < 0.002) {
    vColor = vec3(0.0);
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec3 a = flow(aFromA, aToA, aLine.y);
  vec3 b = flow(aFromB, aToB, aLine.z);
  vec3 mid = (a + b) * 0.5;
  float k = aLine.w;
  vec3 c = mid + (uBend - mid) * uPull + length(b - a) * uWiggle * vec3(sin(k * 91.0), cos(k * 47.0), sin(k * 29.0));
  float t = aLine.x, s = 1.0 - t;
  float w = sin(t * 9.4248 + k * 13.0) * sin(t * 3.14159265) * length(b - a) * uWiggle * 0.22;
  vec3 q = s * s * a + 2.0 * s * t * c + t * t * b + vec3(w, -w * 0.6, w * 0.4);
  q += curlField(q) * uCurl * sqrt(max(0.0, sin(t * 3.14159265)));
  vec4 mv = modelViewMatrix * vec4(q, 1.0);
  float near = uRefDist / max(1.0, -mv.z);
  float other = step(0.5, min(abs(aGroups.x - uFocus), abs(aGroups.y - uFocus)));
  float pulse = smoothstep(0.1, 0.0, abs(fract(t - uTime * 0.11 + k * 7.0) - 0.5));
  float depth = clamp(1.0 - uDepth * (-mv.z - uRefDist) / 70.0, 0.15, 1.5);
  float long_ = mix(1.0, clamp(38.0 / max(1.0, length(b - a)), 0.22, 1.25), uLong);
  vColor = depth * long_ * pow(aColor / max(1e-4, max(aColor.r, max(aColor.g, aColor.b))), vec3(uSat)) * max(aColor.r, max(aColor.g, aColor.b)) * uAlphaMul * uDim * clamp(near * near, 0.3, 1.5) * (1.0 + pulse * uPulse * 3.0) * (1.0 - uFocusAmt * other * ${num(1 - LOOK.focusDim * 0.5)}) * min(period(aMonths.x, uPeriod), period(aMonths.y, uPeriod)) * uLight * shown;
  gl_Position = projectionMatrix * mv;
}
`,
  fragment: /* glsl */ `
varying vec3 vColor;
void main() { gl_FragColor = vec4(vColor, 1.0); }
`,
};

/** After bloom: compress by the brightest channel so dense cores keep their colour, then dither. */
export const TONE_SHADER = {
  uniforms: { tDiffuse: { value: null }, tRound: { value: null } }, // tRound: a small blurred copy of the frame
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform sampler2D tRound;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  // how bright it is round here
  vec3 round_ = texture2D(tRound, vUv).rgb;
  float crowd = max(round_.r, max(round_.g, round_.b));
  c /= 1.0 + ${num(LOOK.hold.strength)} * max(0.0, crowd - ${num(LOOK.hold.knee)});
  float m = max(c.r, max(c.g, c.b));
  // a toe: faint bloom falls back to black, so the sky stays dark between galaxies
  float lit = m * m / (m + ${num(LOOK.tone.toe)});
  float mm = 1.0 - exp(-lit * ${num(LOOK.tone.exposure)});
  c *= mm / max(m, 1e-5);
  c = mix(c, vec3(mm), smoothstep(${num(LOOK.tone.whiteFrom)}, ${num(LOOK.tone.whiteTo)}, m) * ${num(LOOK.tone.white)});
  vec2 q = vUv - 0.5;
  c += vec3(${LOOK.tone.background.map(num).join(', ')}) * (1.0 - dot(q, q) * 1.6);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
}
`,
};
