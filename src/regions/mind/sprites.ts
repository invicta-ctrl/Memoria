// What the brain's dots are drawn with: two small pictures made in code, and the shaders that read them and each
// record's state. No DOM and no three.js, so that the pictures can be tested as numbers.

/**
 * A ball lit from above and to the left, as a picture to look a dot's surface up in: red is the shade its color takes,
 * green the highlight. Rows run up.
 */
export function lightPicture(size: number): Uint8Array {
  const picture = new Uint8Array(size * size * 4);
  const [lx, ly, lz] = [-0.45, 0.6, 0.66];
  for (let i = 0; i < size * size; i += 1) {
    const x = (((i % size) + 0.5) / size) * 2 - 1;
    const y = ((Math.floor(i / size) + 0.5) / size) * 2 - 1;
    const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
    const lit = Math.max(0, (x * lx + y * ly + z * lz) / Math.max(1, Math.hypot(x, y)));
    // The light's mirror image in the ball, towards the eye.
    const mirrored = Math.max(0, 2 * lit * z - lz);
    picture.set([255 * Math.min(1, 0.55 + 0.55 * lit), 255 * mirrored ** 24, 0, 255], i * 4);
  }
  return picture;
}

/** One packed picture: red a glow that falls off from the middle to nothing at the rim, green a fine grain. */
export function glowGrainPicture(size: number): Uint8Array {
  const picture = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i += 1) {
    const x = (((i % size) + 0.5) / size) * 2 - 1;
    const y = ((Math.floor(i / size) + 0.5) / size) * 2 - 1;
    const glow = Math.max(0, 1 - Math.hypot(x, y)) ** 1.5;
    // A number's bits mixed up: a grain with nothing random in it.
    let h = Math.imul(i + 1, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    picture.set([255 * glow, (h ^ (h >>> 13)) >>> 24, 0, 255], i * 4);
  }
  return picture;
}

/** How wide the state picture is: one texel a record, in rows. */
export const STATE_WIDTH = 256;

/** A dot's size on screen: the same for the picture and for picking, so that a press meets what is seen. */
const SIZE = `
  float size = uSize * (chosen ? 2.0 : kind == 1 ? 1.3 + 0.18 * uBreath : 1.0);
  vec4 seen = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * seen;
  gl_PointSize = max(size * uScale / -seen.z, uLeast * (chosen ? 2.0 : 1.0));
`;
/** A record's state from its texel: red its area, green how it stands, blue 1 for chosen, 2 for not matched and 4 for
 * one a live signal is passing. */
const STATE = `
  uniform sampler2D uState;
  uniform float uSize, uScale, uLeast, uBreath;
  vec3 record() { return floor(texelFetch(uState, ivec2(gl_VertexID % ${STATE_WIDTH}, gl_VertexID / ${STATE_WIDTH}), 0).rgb * 255.0 + 0.5); }
`;

export const DOT_VERTEX = `
${STATE}
uniform vec3 uArea[7];
uniform vec3 uText, uBack, uFaint, uSignal, uAi;
varying vec3 vColor;
varying float vKind, vSize, vChosen;
void main() {
  vec3 state = record();
  int kind = int(state.g);
  bool passing = state.b > 3.5;
  bool chosen = mod(state.b, 2.0) > 0.5 || passing;
  vec3 color = uArea[int(state.r)];
  if (kind == 2) color = mix(uFaint, uBack, 0.2);
  if (kind == 3) color = uAi;
  if (chosen) color = passing ? uSignal : uText;
  else if (mod(floor(state.b / 2.0), 2.0) > 0.5) color = mix(color, uBack, 0.8);
  vColor = color;
  vKind = float(kind);
  vChosen = chosen ? 1.0 : 0.0;
  ${SIZE}
  vSize = gl_PointSize;
}`;

/** Where the shapes are empty, as shares of the dot's radius: the drawing and the picking both read these. */
const HOLLOW = '0.55';
const BALL_IN_RING = '0.5';
const BALL_CHOSEN = '0.6';
const RING = '0.74';

// Shapes as well as colors: a settled record is a ball, an organising one a smaller ball in a ring, an orphan a hollow
// ring and an AI's words a frosted diamond. The grain on the surface shows only on a dot drawn large, near the camera.
export const DOT_FRAGMENT = `
uniform sampler2D uLight, uGlow;
varying vec3 vColor;
varying float vKind, vSize, vChosen;
void main() {
  vec2 p = vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y) * 2.0 - 1.0;
  float soft = min(0.5, 2.0 / vSize);
  float r = length(p);
  float grain = texture2D(uGlow, gl_PointCoord).g;
  vec3 color = vColor;
  float alpha;
  if (vKind > 2.5) {
    alpha = (1.0 - smoothstep(1.0 - soft, 1.0, abs(p.x) + abs(p.y))) * (0.85 + 0.15 * grain);
  } else if (vKind > 1.5) {
    alpha = (1.0 - smoothstep(1.0 - soft, 1.0, r)) * smoothstep(${HOLLOW} - soft, ${HOLLOW}, r);
  } else {
    // The chosen one is a ball inside its own glow.
    float core = vChosen > 0.5 ? ${BALL_CHOSEN} : vKind > 0.5 ? ${BALL_IN_RING} : 1.0;
    vec2 light = texture2D(uLight, p / core * 0.5 + 0.5).rg;
    color = vColor * light.r + light.g * 0.35;
    color *= 1.0 + smoothstep(18.0, 40.0, vSize) * (grain - 0.5) * 0.3;
    alpha = 1.0 - smoothstep(core - soft, core, r);
    float around = vChosen > 0.5 ? texture2D(uGlow, gl_PointCoord).r * 1.6 : vKind > 0.5 ? (1.0 - smoothstep(1.0 - soft, 1.0, r)) * smoothstep(${RING} - soft, ${RING}, r) : 0.0;
    if (around > alpha) {
      alpha = min(1.0, around);
      color = vColor;
    }
  }
  if (alpha < 0.08) discard;
  gl_FragColor = vec4(color, alpha);
}`;

/** For picking: each record's number as its color, over its own shape only, so that a press finds what is seen there.
 * A near miss, or the empty middle of a ring with nothing behind it, is found by looking around the press. */
export const PICK_VERTEX = `
${STATE}
attribute vec3 pickColor;
varying vec3 vId;
varying float vKind, vChosen;
void main() {
  vec3 state = record();
  int kind = int(state.g);
  bool chosen = mod(state.b, 2.0) > 0.5;
  vId = pickColor;
  vKind = float(kind);
  vChosen = chosen ? 1.0 : 0.0;
  ${SIZE}
}`;

/** The light that travels a signal's lines: a glow in the signal's color. */
export const LIGHT_VERTEX = `
uniform float uScale, uLeast;
void main() {
  vec4 seen = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * seen;
  gl_PointSize = max(0.14 * uScale / -seen.z, uLeast * 2.0);
}`;

export const LIGHT_FRAGMENT = `
uniform sampler2D uGlow;
uniform vec3 uSignal;
void main() {
  float glow = min(1.0, texture2D(uGlow, gl_PointCoord).r * 2.2);
  if (glow < 0.05) discard;
  gl_FragColor = vec4(uSignal, glow);
}`;

export const PICK_FRAGMENT = `
varying vec3 vId;
varying float vKind, vChosen;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
  float core = vChosen > 0.5 ? ${BALL_CHOSEN} : vKind > 0.5 ? ${BALL_IN_RING} : 1.0;
  bool ringed = vChosen < 0.5 && vKind > 0.5 && r >= ${RING} && r <= 1.0;
  bool solid = vKind > 2.5 ? abs(p.x) + abs(p.y) <= 1.0 : vKind > 1.5 ? r >= ${HOLLOW} && r <= 1.0 : r <= core || ringed;
  if (!solid) discard;
  gl_FragColor = vec4(vId, 1.0);
}`;
