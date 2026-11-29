/**
 * L3 — GEB
 * Input: 置き手紙の一覧、カメラ映像または WebXR のセッション、端末の向き・ドラッグ・タップ、雰囲気の選択。
 * Output: 現実の風景を紅葉の絵のような色と光に描きかえ（絵筆のようなぼかし、金色の光の筋、手前の紅葉）、頭上に張りめぐらせた赤い糸に置き手紙を結んで見せる 3D 表示。糸には小さな灯りがともり、紅葉が舞う。カメラ映像には和の色調（茜・墨・宵）をかけ、結びを解く・結びなおす・書いた紙を折って結ぶ動きを描く。
 * Pos: [L2](L2.md) 置き手紙の AR 表示（検討中の試作）。LetterLens.web.tsx が画面の操作と組み合わせて使う。
 * Effects/Dependencies: three.js で WebGL に描く。映像は端末の中で描くだけで、保存・送信しない。WebXR（Android の Chrome）では床の高さを検出して糸を張る。
 * 方位が分かる端末では糸を北に合わせ、置き手紙を保存された位置（arSlot）に結ぶので、同じ場所の誰が見ても同じ方角に見える。
 */
import * as THREE from 'three';
import type { Letter } from '../shared/contracts';
import {
  glowCanvas, hash, knotTailCanvas, letterNumbers, mapleCanvas, mapleFrameCanvas, PAPER_RATIO, paperCanvas, washiCanvas, writtenCanvas,
} from './LetterLensPaper';

export interface Look {
  name: string;
  saturation: number;
  contrast: number;
  brightness: number;
  sepia: number;
  /** RGBA, top and bottom of a vertical gradient laid over the scene. */
  tintTop: [number, number, number, number];
  tintBottom: [number, number, number, number];
  /** 0 soft light, 1 multiply, 2 overlay. */
  tintMode: number;
  glow: [number, number, number, number];
  glowAt: [number, number];
  vignette: number;
  grain: number;
  light: number;
  lightIntensity: number;
  paperGlow: number;
  /** Soft halo around bright things (lights, sky), 0–1. */
  bloom: number;
  /** Shafts of light from the sun (screen position, above the top edge), 0–1. */
  rays: number;
  sunAt: [number, number];
  rayColor: [number, number, number];
  /** Out-of-focus maple leaves in the top corners, 0–1. */
  frame: number;
  /** How far greens turn to autumn colours, 0–1. */
  autumn: number;
  /** How strongly the colour change is laid over the real image, 0–1. */
  amount: number;
}

export const looks: Look[] = [
  {
    name: '紅葉',
    saturation: 1.38, contrast: 1.08, brightness: 1.07, sepia: 0.1,
    tintTop: [1, 0.74, 0.42, 0.6], tintBottom: [0.78, 0.3, 0.18, 0.42], tintMode: 0,
    glow: [1, 0.8, 0.5, 0.35], glowAt: [0.86, 0.98], vignette: 0.3, grain: 0.03,
    light: 0xffd3a0, lightIntensity: 2.4, paperGlow: 0.32, bloom: 0.4,
    rays: 0.22, sunAt: [0.9, 1.12], rayColor: [1, 0.78, 0.45], frame: 1, autumn: 0.9, amount: 0.55,
  },
  {
    name: '墨',
    saturation: 0, contrast: 1.22, brightness: 1.06, sepia: 0.16,
    tintTop: [0.96, 0.92, 0.84, 0.42], tintBottom: [0.17, 0.14, 0.13, 0.36], tintMode: 0,
    glow: [0.98, 0.96, 0.92, 0.3], glowAt: [0.5, 0.8], vignette: 0.6, grain: 0.1,
    light: 0xf4efe6, lightIntensity: 2.0, paperGlow: 0.18, bloom: 0.55,
    rays: 0.12, sunAt: [0.9, 1.12], rayColor: [1, 1, 1], frame: 0.85, autumn: 0, amount: 0.75,
  },
  {
    name: '宵',
    saturation: 0.9, contrast: 1.1, brightness: 0.9, sepia: 0,
    tintTop: [0.16, 0.24, 0.66, 0.9], tintBottom: [0.4, 0.22, 0.52, 0.8], tintMode: 0,
    glow: [1, 0.6, 0.28, 0.5], glowAt: [0.5, 0.0], vignette: 0.58, grain: 0.06,
    light: 0xc0caff, lightIntensity: 1.8, paperGlow: 0.55, bloom: 1,
    rays: 0, sunAt: [0.9, 1.12], rayColor: [1, 1, 1], frame: 0.7, autumn: 0.85, amount: 0.65,
  },
];

export interface LensEvents {
  onKnot: (letterId: string) => void;
  onHints: (left: number, right: number) => void;
  /** WebXR: the threads have been hung above the detected floor. */
  onPlaced: () => void;
  /** WebXR: the floor has been found (true) or lost (false) before placing. */
  onFloor: (found: boolean) => void;
  onXrEnd: () => void;
}

const EYE_HEIGHT = 1.35;
/** The red threads run between bearings (degrees; 0 ahead, positive to the right) on a circle around the viewer. */
const CANOPY_RADIUS = 4.2;
const THREADS: [number, number, number][] = [
  [-110, 0, 2.12], [-50, 60, 2.24], [0, 110, 2.06], [-160, -50, 2.18], [50, 160, 2.1], [120, 230, 2.2], [-220, -110, 2.14],
];
const THREAD_SAG = 0.16;
const SLOT_GAP = 0.32;
const LIGHT_GAP = 0.3;
const MAX_LETTERS = 60;
/** What falls through the air. Only autumn is used for now; other seasons can add their own. */
const FALLING = { count: 90, size: 0.065, colours: [0xb3261e, 0xc8321e, 0xe0552a, 0xf07a2c, 0xf4a23a, 0xe8c04a] };
const MOTES = 40;
const PAPER_WIDTH = 0.24;
const PAPER_HEIGHT = PAPER_WIDTH * PAPER_RATIO;
const HELD_DISTANCE = 0.56;
/** Size of the folded strip relative to the open paper. */
const STRIP = { x: 0.23, y: 0.8 };
/** Paper is folded like an omikuji: accordion pleats across until it is a strip, then the top folds over. */
const PLEATS = 6;
const PLEAT_ANGLE = Math.acos(STRIP.x);
const FLAP = 1 - STRIP.y;
/** From a knot's origin on the thread to where the centre of its folded strip hangs. */
const STRIP_DROP = -0.03;
/** Knots are drawn larger than real omikuji so the letters stand out on the threads. */
const KNOT_SCALE = 1.7;

interface Paper {
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  /** 0 = flat, 1 = folded: `pleat` across into a strip, `flap` the top folded over. */
  fold: (pleat: number, flap: number) => void;
}

const ease = {
  inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  out: (t: number) => 1 - (1 - t) ** 3,
  back: (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2,
};
const span = (t: number, from: number, to: number) => Math.min(1, Math.max(0, (t - from) / (to - from)));

interface Tween { start: number; duration: number; update: (t: number) => void; done?: () => void }

interface Knot {
  letter: Letter;
  number: number;
  group: THREE.Group;
  band: THREE.Mesh;
  strip: THREE.Group;
  hit: THREE.Mesh;
  phase: number;
  hidden: boolean;
  appear: number;
  slot: number;
}

const screenVertex = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const gradeFragment = `
uniform sampler2D tSource;
uniform sampler2D tFrame;
uniform float uMix, uTime, uSat, uCon, uBri, uSepia, uVig, uGrain, uAspect, uTintMode, uBloom, uRays, uFrame, uAutumn, uAmount;
uniform vec4 uTintTop, uTintBottom, uGlow;
uniform vec2 uGlowAt, uTexel, uSunAt;
uniform vec3 uRayColor;
varying vec2 vUv;
vec3 toSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 softLight(vec3 b, vec3 s) { return mix(2.0 * b * s + b * b * (1.0 - 2.0 * s), sqrt(b) * (2.0 * s - 1.0) + 2.0 * b * (1.0 - s), step(0.5, s)); }
vec3 overlayBlend(vec3 b, vec3 s) { return mix(2.0 * b * s, 1.0 - 2.0 * (1.0 - b) * (1.0 - s), step(0.5, b)); }
float rand(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 rgb2hsv(vec3 c) {
  vec4 k = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, k.wz), vec4(c.gb, k.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1e-10)), d / (q.x + 1e-10), q.x);
}
vec3 hsv2rgb(vec3 c) {
  vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}
vec3 bright(vec2 uv) {
  vec3 c = clamp(toSrgb(texture2D(tSource, uv).rgb), 0.0, 1.0);
  return c * smoothstep(0.6, 1.0, dot(c, vec3(0.299, 0.587, 0.114)));
}
void main() {
  vec3 base = clamp(toSrgb(texture2D(tSource, vUv).rgb), 0.0, 1.0);
  // A soft halo around lights and bright sky, for a dreamy look.
  vec3 halo = vec3(0.0);
  for (int i = 0; i < 10; i++) {
    float a = float(i) * 0.6283;
    vec2 dir = vec2(cos(a), sin(a)) * uTexel;
    halo += bright(vUv + dir * 9.0) + bright(vUv + dir * 22.0) * 0.7;
  }
  halo /= 17.0;
  // Out-of-focus maple leaves in the top corners, swaying a little; graded together with the scene.
  vec4 leaves = texture2D(tFrame, vec2(vUv.x + sin(uTime * 0.6) * 0.004, vUv.y + cos(uTime * 0.5) * 0.003));
  vec3 framed = mix(base, leaves.rgb, leaves.a * uFrame);
  vec3 c = framed * uBri;
  c = (c - 0.5) * uCon + 0.5;
  float luma = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(luma), c, uSat);
  // Autumn: greens and teals of the real scene turn to red (in shadow), orange and gold (in light).
  vec3 hsv = rgb2hsv(clamp(c, 0.0, 1.0));
  float hue = hsv.x * 360.0;
  float leafy = smoothstep(50.0, 85.0, hue) * (1.0 - smoothstep(175.0, 205.0, hue)) * smoothstep(0.08, 0.25, hsv.y);
  float patches = sin(vUv.x * 9.0 + vUv.y * 4.0) * sin(vUv.y * 7.0 - vUv.x * 3.0);
  float autumn = (mix(2.0, 30.0, smoothstep(0.3, 0.98, hsv.z)) + patches * 9.0) / 360.0;
  autumn = fract(autumn + 1.0);
  hsv.x = mix(hsv.x, autumn, leafy * uAutumn);
  hsv.y = mix(hsv.y, min(1.0, hsv.y * 1.15 + 0.08), leafy * uAutumn);
  c = hsv2rgb(hsv);
  vec3 sepia = vec3(dot(c, vec3(0.393, 0.769, 0.189)), dot(c, vec3(0.349, 0.686, 0.168)), dot(c, vec3(0.272, 0.534, 0.131)));
  c = clamp(mix(c, sepia, uSepia), 0.0, 1.0);
  // Only part of the colour change is applied, so the real scene still shows through.
  c = mix(framed, clamp(c, 0.0, 1.0), uAmount);
  vec4 tint = mix(uTintBottom, uTintTop, vUv.y);
  tint.a *= uAmount;
  vec3 blended = uTintMode > 1.5 ? overlayBlend(c, tint.rgb) : uTintMode > 0.5 ? c * tint.rgb : softLight(c, tint.rgb);
  c = mix(c, blended, tint.a);
  float glow = smoothstep(0.75, 0.0, length((vUv - uGlowAt) * vec2(uAspect, 1.0))) * uGlow.a;
  c = 1.0 - (1.0 - c) * (1.0 - uGlow.rgb * glow);
  float edge = smoothstep(0.38, 0.98, length((vUv - 0.5) * vec2(1.25, 1.0) * 1.55));
  c *= 1.0 - uVig * edge;
  c = 1.0 - (1.0 - c) * (1.0 - halo * uBloom * vec3(1.0, 0.86, 0.72));
  // Shafts of sunlight falling in from above.
  vec2 toSun = (vUv - uSunAt) * vec2(uAspect, 1.0);
  float angle = atan(toSun.y, toSun.x);
  float shafts = smoothstep(0.5, 1.0, 0.5 + 0.5 * sin(angle * 23.0 + uTime * 0.12) * sin(angle * 37.0 - uTime * 0.09 + 1.3));
  float reach = smoothstep(1.7, 0.1, length(toSun));
  c = 1.0 - (1.0 - c) * (1.0 - uRayColor * shafts * reach * uRays);
  c += (rand(floor(vUv * vec2(uAspect, 1.0) * 700.0) + fract(uTime * 7.0) * 31.0) - 0.5) * uGrain;
  gl_FragColor = vec4(mix(base, clamp(c, 0.0, 1.0), uMix), 1.0);
}`;

// Points of light (string lights, floating lights, sparkles), added on top with a soft twinkle.
const sparkVertex = `
attribute float aPhase;
uniform float uTime, uSize, uScale;
varying float vTwinkle;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vTwinkle = 0.6 + 0.4 * sin(uTime * (1.1 + fract(aPhase * 7.13)) + aPhase * 6.2832);
  gl_PointSize = uSize * uScale / max(-mv.z, 0.05);
  gl_Position = projectionMatrix * mv;
}`;
const sparkFragment = `
uniform sampler2D tGlow;
uniform vec3 uColor;
uniform float uOpacity;
varying float vTwinkle;
void main() { gl_FragColor = vec4(uColor * texture2D(tGlow, gl_PointCoord).rgb * vTwinkle * uOpacity, 1.0); }`;

// The camera image repainted with broad strokes (a Kuwahara filter): flat areas of colour with crisp edges, like a painting.
const paintFragment = `
uniform sampler2D tVideo;
uniform vec2 uScale, uStep;
varying vec2 vUv;
void main() {
  vec2 uv = (vUv - 0.5) * uScale + 0.5;
  vec3 mean[4];
  vec3 square[4];
  for (int k = 0; k < 4; k++) { mean[k] = vec3(0.0); square[k] = vec3(0.0); }
  for (int j = 0; j <= 3; j++) {
    for (int i = 0; i <= 3; i++) {
      vec3 a = texture2D(tVideo, uv + vec2(-float(i), -float(j)) * uStep).rgb;
      vec3 b = texture2D(tVideo, uv + vec2(float(i), -float(j)) * uStep).rgb;
      vec3 c = texture2D(tVideo, uv + vec2(-float(i), float(j)) * uStep).rgb;
      vec3 d = texture2D(tVideo, uv + vec2(float(i), float(j)) * uStep).rgb;
      mean[0] += a; square[0] += a * a;
      mean[1] += b; square[1] += b * b;
      mean[2] += c; square[2] += c * c;
      mean[3] += d; square[3] += d * d;
    }
  }
  vec3 best = mean[0] / 16.0;
  float least = 1e9;
  for (int k = 0; k < 4; k++) {
    vec3 m = mean[k] / 16.0;
    vec3 v = abs(square[k] / 16.0 - m * m);
    float spread = v.r + v.g + v.b;
    if (spread < least) { least = spread; best = m; }
  }
  gl_FragColor = vec4(best, 1.0);
}`;

// The painted image laid over the real one: the camera stays recognisable, with a touch of brushwork.
const copyFragment = `
uniform sampler2D tPaint, tVideo;
uniform vec2 uScale;
uniform float uPaint;
varying vec2 vUv;
void main() {
  vec4 real = texture2D(tVideo, (vUv - 0.5) * uScale + 0.5);
  gl_FragColor = mix(real, texture2D(tPaint, vUv), uPaint);
}`;

// In WebXR the camera image is composited by the browser, so the look is laid over it as a translucent veil.
const veilFragment = `
uniform sampler2D tFrame;
uniform float uMix, uAspect, uVig, uFrame, uTime;
uniform vec4 uTintTop, uTintBottom, uGlow;
uniform vec2 uGlowAt;
varying vec2 vUv;
void main() {
  vec4 tint = mix(uTintBottom, uTintTop, vUv.y);
  float glow = smoothstep(0.75, 0.0, length((vUv - uGlowAt) * vec2(uAspect, 1.0))) * uGlow.a;
  float edge = smoothstep(0.38, 0.98, length((vUv - 0.5) * vec2(1.25, 1.0) * 1.55)) * uVig;
  vec3 color = mix(tint.rgb, uGlow.rgb, glow);
  float alpha = clamp(tint.a * 0.32 + glow * 0.25, 0.0, 0.45);
  color = mix(color, vec3(0.08, 0.04, 0.03), edge / max(alpha + edge, 0.001));
  alpha += edge * 0.8;
  vec4 leaves = texture2D(tFrame, vec2(vUv.x + sin(uTime * 0.6) * 0.004, vUv.y));
  color = mix(color, leaves.rgb, leaves.a * uFrame);
  gl_FragColor = vec4(color, max(alpha, leaves.a * uFrame) * uMix);
}`;

function textureOf(source: HTMLCanvasElement) {
  const texture = new THREE.CanvasTexture(source);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export class LensScene {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(60, 1, 0.02, 80);
  private readonly anchor = new THREE.Group();
  private readonly slots: THREE.Vector3[] = [];
  /** Letters tied in this session keep the place on the thread where they were tied. */
  private readonly tiedAt = new Map<string, number>();
  private readonly sparkMaterials: THREE.ShaderMaterial[] = [];
  private readonly glowTexture = new THREE.CanvasTexture(glowCanvas());
  private readonly leafTexture = textureOf(mapleCanvas());
  private readonly frameTexture = new THREE.CanvasTexture(mapleFrameCanvas());
  private leaves: THREE.InstancedMesh | null = null;
  private readonly leafState: { position: THREE.Vector3; speed: number; spin: THREE.Vector3; phase: number }[] = [];
  private paintTarget: THREE.WebGLRenderTarget | null = null;
  private paintMaterial: THREE.ShaderMaterial | null = null;
  private readonly paintScene = new THREE.Scene();
  private motes: THREE.Points | null = null;
  private readonly moteVelocity: THREE.Vector3[] = [];
  private readonly knots = new Map<string, Knot>();
  private readonly tweens: Tween[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly hemi = new THREE.HemisphereLight(0xffffff, 0x6b5a4a, 1.1);
  private readonly sun = new THREE.DirectionalLight(0xffffff, 2);
  private readonly fadeMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly paperMaterials = new Set<THREE.MeshStandardMaterial>();
  private readonly washiTexture = textureOf(washiCanvas(7));
  private readonly bandTexture = textureOf(washiCanvas(11, '#F1E7D2'));
  private readonly disposables: { dispose: () => void }[] = [];
  private readonly timer = new THREE.Timer();
  private readonly handScene = new THREE.Scene();
  private readonly handLight = new THREE.DirectionalLight(0xffffff, 1.5);
  private readonly grade: THREE.ShaderMaterial;
  private readonly gradeScene = new THREE.Scene();
  private readonly backScene = new THREE.Scene();
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly veil: THREE.Mesh;
  private readonly scenery = new THREE.Group();
  private readonly reticle: THREE.Mesh;
  private target: THREE.WebGLRenderTarget;
  private videoTexture: THREE.VideoTexture | null = null;
  private mode: 'camera' | 'scenery' | 'xr' = 'scenery';
  private held: { letterId: string; paper: Paper; follow: boolean } | null = null;
  private lookIndex = 0;
  private atmosphere = 0;
  private placed = false;
  private aligned = false;
  private sensor = false;
  /** Compass: added to the phone's relative heading to make it relative to north (degrees), once known. */
  private northOffset: number | null = null;
  private lastAlpha: number | null = null;
  private compassAlpha: number | null = null;
  private revealed = false;
  private yaw = 0;
  private pitch = 0;
  private sway = 1;
  private hints = { left: -1, right: -1 };
  private hintTimer = 0;
  private hitSource: XRHitTestSource | null = null;
  private controller: THREE.XRTargetRaySpace | null = null;
  private floorFound = false;
  private readonly resizeObserver: ResizeObserver;

  constructor(private readonly container: HTMLElement, private readonly events: LensEvents) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    const canvas = this.renderer.domElement;
    canvas.style.position = 'absolute';
    canvas.style.inset = '0';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    container.prepend(canvas);
    this.target = this.makeTarget();

    this.scene.add(this.camera, this.anchor, this.hemi, this.sun, this.scenery);
    // Paper held in hand is lit from above and slightly behind the viewer, so its folds catch light and shade.
    this.handScene.add(new THREE.HemisphereLight(0xfff8ee, 0x9a8a7a, 1.6), this.handLight, this.handLight.target);
    this.sun.position.set(-2, 4, 3);
    this.camera.rotation.order = 'YXZ';
    this.anchor.position.set(0, -EYE_HEIGHT, 0);

    this.grade = new THREE.ShaderMaterial({
      vertexShader: screenVertex, fragmentShader: gradeFragment, depthTest: false, depthWrite: false,
      uniforms: {
        tSource: { value: this.target.texture }, uMix: { value: 0 }, uTime: { value: 0 }, uSat: { value: 1 }, uCon: { value: 1 },
        uBri: { value: 1 }, uSepia: { value: 0 }, uVig: { value: 0 }, uGrain: { value: 0 }, uAspect: { value: 1 }, uTintMode: { value: 0 },
        uTintTop: { value: new THREE.Vector4() }, uTintBottom: { value: new THREE.Vector4() }, uGlow: { value: new THREE.Vector4() },
        uGlowAt: { value: new THREE.Vector2() }, uTexel: { value: new THREE.Vector2(0.001, 0.001) }, uBloom: { value: 0 },
        tFrame: { value: this.frameTexture }, uFrame: { value: 0 }, uRays: { value: 0 }, uSunAt: { value: new THREE.Vector2() },
        uRayColor: { value: new THREE.Vector3() }, uAutumn: { value: 0 }, uAmount: { value: 1 },
      },
    });
    this.gradeScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.grade));

    const veilMaterial = new THREE.ShaderMaterial({
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: veilFragment, transparent: true, depthTest: false, depthWrite: false,
      uniforms: this.grade.uniforms,
    });
    this.veil = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), veilMaterial);
    this.veil.renderOrder = 10;
    this.veil.visible = false;
    this.veil.position.z = -0.1;
    this.camera.add(this.veil);

    this.reticle = new THREE.Mesh(
      new THREE.RingGeometry(0.11, 0.14, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xfbf6ea, transparent: true, opacity: 0.9 }),
    );
    this.reticle.matrixAutoUpdate = false;
    this.reticle.visible = false;
    this.scene.add(this.reticle);

    this.buildScenery();
    this.buildCanopy();
    this.setLook(0);
    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.renderer.setAnimationLoop((time, frame) => this.frame(time, frame));
  }

  private makeTarget() {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    return new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), { type: THREE.HalfFloatType, samples: 4 });
  }

  private resize() {
    if (this.renderer.xr.isPresenting) return;
    const width = this.container.clientWidth || 1;
    const height = this.container.clientHeight || 1;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.target.setSize(size.x, size.y);
    this.grade.uniforms.uAspect.value = width / height;
    this.grade.uniforms.uTexel.value.set(1 / size.x, 1 / size.y).multiplyScalar(this.renderer.getPixelRatio());
    const focal = size.y / 2 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    for (const material of this.sparkMaterials) material.uniforms.uScale.value = focal;
    this.paintTarget?.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2));
    this.fitVideo();
    const heightAt = 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 0.1;
    this.veil.scale.set(heightAt * this.camera.aspect * 1.05, heightAt * 1.05, 1);
  }

  private fitVideo() {
    const video = this.videoTexture?.image as HTMLVideoElement | undefined;
    if (!video || !this.paintMaterial || !video.videoWidth) return;
    const screen = this.camera.aspect;
    const source = video.videoWidth / video.videoHeight;
    const scale = new THREE.Vector2(screen < source ? screen / source : 1, screen < source ? 1 : source / screen);
    this.paintMaterial.uniforms.uScale.value.copy(scale);
    // Brush size: about 1/220 of the visible height, whatever the camera's resolution.
    this.paintMaterial.uniforms.uStep.value.set(scale.x / 220 / screen, scale.y / 220);
  }

  // Stand-in surroundings for screens without a camera: an evening sky, the ground and low buildings.
  private buildScenery() {
    const sky = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vDir; void main() {
        float h = clamp(vDir.y * 1.6 + 0.12, 0.0, 1.0);
        vec3 c = mix(vec3(0.98, 0.66, 0.52), vec3(0.2, 0.22, 0.4), pow(h, 0.7));
        c = mix(vec3(0.36, 0.3, 0.3), c, smoothstep(-0.08, 0.02, vDir.y));
        gl_FragColor = vec4(pow(c, vec3(2.2)), 1.0); }`,
    }));
    const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 48).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x6a5c52, roughness: 1 }));
    ground.position.y = -EYE_HEIGHT;
    const roofs = new THREE.MeshStandardMaterial({ color: 0x3a2c30, roughness: 1 });
    for (let index = 0; index < 14; index++) {
      const angle = (index / 14) * Math.PI * 2 + 0.3;
      const height = 2.5 + (hash(`b${index}`) % 50) / 10;
      const building = new THREE.Mesh(new THREE.BoxGeometry(5, height, 4), roofs);
      building.position.set(Math.sin(angle) * 26, -EYE_HEIGHT + height / 2, -Math.cos(angle) * 26);
      building.rotation.y = -angle;
      this.scenery.add(building);
    }
    this.scenery.add(sky, ground);
    this.scenery.visible = false;
  }

  private fadeInMaterial(color: number, roughness = 0.65) {
    const material = new THREE.MeshStandardMaterial({ color, roughness, transparent: !this.revealed, opacity: this.revealed ? 1 : 0 });
    this.fadeMaterials.push(material);
    return material;
  }

  private sparkMaterial(size: number, color: number) {
    const material = new THREE.ShaderMaterial({
      vertexShader: sparkVertex, fragmentShader: sparkFragment, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {
        tGlow: { value: this.glowTexture }, uColor: { value: new THREE.Color(color) }, uOpacity: { value: 0 }, uTime: { value: 0 },
        uSize: { value: size }, uScale: { value: 900 },
      },
    });
    this.sparkMaterials.push(material);
    return material;
  }

  private sparkPoints(positions: THREE.Vector3[], material: THREE.ShaderMaterial) {
    const geometry = new THREE.BufferGeometry().setFromPoints(positions);
    geometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(positions.map(() => Math.random()), 1));
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    return points;
  }

  /**
   * The red thread of ENISHI, strung overhead in every direction: fine vermilion threads that sag a little,
   * small warm lights along them, leaves and lights drifting down. Letters are tied where the threads come closest.
   */
  private buildCanopy() {
    const thread = this.fadeInMaterial(0xc0242f, 0.55);
    thread.emissive.setHex(0x5a0a10);
    const lights: THREE.Vector3[] = [];
    const perThread: { slots: THREE.Vector3[]; front: number }[] = [];
    THREADS.forEach(([from, to, height]) => {
      const at = (degrees: number) => {
        const angle = THREE.MathUtils.degToRad(degrees);
        return new THREE.Vector3(Math.sin(angle) * CANOPY_RADIUS, height + (hash(`${degrees}`) % 12) / 100, -Math.cos(angle) * CANOPY_RADIUS);
      };
      const start = at(from);
      const end = at(to);
      const length = start.distanceTo(end);
      const middle = start.clone().add(end).multiplyScalar(0.5);
      middle.y -= 2 * THREAD_SAG * (length / 6.5);
      const curve = new THREE.QuadraticBezierCurve3(start, middle, end);
      this.anchor.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 64, 0.0045, 6, false), thread));
      const total = curve.getLength();
      for (let d = LIGHT_GAP / 2; d < total; d += LIGHT_GAP) lights.push(curve.getPointAt(d / total).add(new THREE.Vector3(0, -0.02, 0)));
      // Slots from the middle of the thread (nearest the viewer) outwards, alternating sides.
      const slots: THREE.Vector3[] = [];
      const step = SLOT_GAP / total;
      for (let k = 0; ; k++) {
        const offset = Math.ceil(k / 2) * step * (k % 2 ? 1 : -1);
        if (Math.abs(offset) > 0.5 - 0.6 / total) break;
        slots.push(curve.getPointAt(0.5 + offset));
      }
      const bearing = (from + to) / 2;
      perThread.push({ slots, front: Math.abs(THREE.MathUtils.euclideanModulo(bearing + 180, 360) - 180) });
    });
    perThread.sort((a, b) => a.front - b.front);
    for (let round = 0; this.slots.length < MAX_LETTERS && perThread.some(item => item.slots.length > round); round++) {
      for (const item of perThread) if (item.slots[round]) this.slots.push(item.slots[round]);
    }
    this.anchor.add(this.sparkPoints(lights, this.sparkMaterial(0.13, 0xffc27a)));

    const falling = new THREE.InstancedMesh(new THREE.PlaneGeometry(FALLING.size, FALLING.size),
      new THREE.MeshBasicMaterial({ map: this.leafTexture, transparent: true, alphaTest: 0.05, depthWrite: false, side: THREE.DoubleSide, opacity: 0 }), FALLING.count);
    falling.frustumCulled = false;
    const tint = new THREE.Color();
    for (let index = 0; index < FALLING.count; index++) {
      falling.setColorAt(index, tint.setHex(FALLING.colours[index % FALLING.colours.length]));
      this.leafState.push({
        position: this.driftStart(Math.random() * 3), speed: 0.1 + Math.random() * 0.12,
        spin: new THREE.Vector3(Math.random() * 2, Math.random() * 2, Math.random() * 2), phase: Math.random() * 10,
      });
    }
    this.leaves = falling;
    this.anchor.add(falling);

    const motes = Array.from({ length: MOTES }, () => this.driftStart(0.6 + Math.random() * 2.2));
    motes.forEach(() => this.moteVelocity.push(new THREE.Vector3((Math.random() - 0.5) * 0.06, (Math.random() - 0.3) * 0.04, (Math.random() - 0.5) * 0.06)));
    this.motes = this.sparkPoints(motes, this.sparkMaterial(0.05, 0xffd9a0));
    this.anchor.add(this.motes);
  }

  /** A random point around the viewer, between 0.6 m and 4.4 m away, at the given height above the floor. */
  private driftStart(height: number) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 0.6 + Math.random() * 3.8;
    return new THREE.Vector3(Math.sin(angle) * radius, height, -Math.cos(angle) * radius);
  }

  /** A soft bloom of light that opens and fades where a knot is tied or untied. */
  private halo(at: THREE.Vector3, size = 0.6) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.glowTexture, color: 0xffd9a8, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    }));
    sprite.position.copy(this.anchor.worldToLocal(at.clone()));
    this.anchor.add(sprite);
    this.animate(900, t => {
      sprite.scale.setScalar(0.05 + size * ease.out(t));
      sprite.material.opacity = 0.95 * (1 - t) ** 1.5;
    }, () => {
      sprite.removeFromParent();
      sprite.material.dispose();
    });
  }

  /** Sparks fly up where a knot is tied or comes undone. */
  private sparkle(at: THREE.Vector3, count = 18) {
    const local = this.anchor.worldToLocal(at.clone());
    const material = this.sparkMaterial(0.04, 0xffe6b8);
    const velocities = Array.from({ length: count }, () => new THREE.Vector3((Math.random() - 0.5) * 0.5, Math.random() * 0.45 + 0.05, (Math.random() - 0.5) * 0.5));
    const points = this.sparkPoints(velocities.map(() => local.clone()), material);
    material.uniforms.uScale.value = this.sparkMaterials[0]?.uniforms.uScale.value ?? 900;
    this.anchor.add(points);
    const position = points.geometry.getAttribute('position') as THREE.BufferAttribute;
    this.animate(1200, t => {
      velocities.forEach((velocity, index) => {
        position.setXYZ(index, local.x + velocity.x * t, local.y + velocity.y * t - 0.2 * t * t, local.z + velocity.z * t);
      });
      position.needsUpdate = true;
      material.uniforms.uOpacity.value = 1.6 * (1 - t);
    }, () => {
      points.removeFromParent();
      points.geometry.dispose();
      material.dispose();
      this.sparkMaterials.splice(this.sparkMaterials.indexOf(material), 1);
    });
  }

  private paperMaterial(map: THREE.Texture) {
    const material = new THREE.MeshStandardMaterial({
      // The glow follows the paper's own pattern, so ink stays dark while the paper brightens.
      map, emissiveMap: map, side: THREE.DoubleSide, roughness: 0.92, emissive: 0xfff2dc, emissiveIntensity: looks[this.lookIndex].paperGlow,
    });
    this.paperMaterials.add(material);
    return material;
  }

  private buildKnot(letter: Letter, number: number): Knot {
    const group = new THREE.Group();
    const strip = new THREE.Group();
    const seed = hash(letter.id);
    const tail = textureOf(knotTailCanvas(number, seed));
    this.disposables.push(tail);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(0.047, 0.078), this.paperMaterial(this.washiTexture));
    top.position.set(0, 0.052, 0.005);
    const lower = new THREE.Mesh(new THREE.PlaneGeometry(0.055, 0.2), this.paperMaterial(tail));
    lower.position.set(0, -0.117, 0.005);
    strip.add(top, lower);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.038, 0.018), this.paperMaterial(this.bandTexture));
    band.rotation.z = -0.13;
    const hit = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.42, 0.1), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = -0.05;
    hit.userData.letterId = letter.id;
    group.add(strip, band, hit);
    group.rotation.order = 'YXZ';
    group.scale.setScalar(0.001);
    return { letter, number, group, band, strip, hit, phase: (seed % 628) / 100, hidden: false, appear: 0, slot: -1 };
  }

  /** Ties the letters on the threads, oldest first in the nearest places; new letters are tied, missing ones removed. */
  setLetters(letters: Letter[], hiddenId: string | null = null) {
    const shown = [...letters].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, Math.min(MAX_LETTERS, this.slots.length));
    const numbers = letterNumbers(letters);
    shown.sort((a, b) => (numbers.get(a.id) ?? 0) - (numbers.get(b.id) ?? 0));
    for (const [id, knot] of this.knots) {
      if (shown.some(letter => letter.id === id)) continue;
      knot.group.removeFromParent();
      this.knots.delete(id);
    }
    // Letters keep the place they were tied at (saved with the letter); if two chose the same place,
    // the older one keeps it. Letters without a place fill the free ones, oldest first, from the front.
    const chosen = new Map<string, number>();
    const reserved = new Set<number>();
    for (const letter of shown) {
      const slot = letter.arSlot ?? this.tiedAt.get(letter.id);
      if (slot === undefined || slot === null || slot < 0 || slot >= this.slots.length || reserved.has(slot)) continue;
      chosen.set(letter.id, slot);
      reserved.add(slot);
    }
    let next = 0;
    shown.forEach((letter, index) => {
      const number = numbers.get(letter.id) ?? index + 1;
      let slotIndex = chosen.get(letter.id);
      if (slotIndex === undefined) {
        while (reserved.has(next)) next++;
        slotIndex = next++;
      }
      let knot = this.knots.get(letter.id);
      if (knot && knot.number !== number) {
        knot.group.removeFromParent();
        knot = undefined;
      }
      if (!knot) {
        knot = this.buildKnot(letter, number);
        knot.appear = this.placed || this.mode !== 'xr' ? this.timer.getElapsed() + 0.4 + index * 0.08 : Infinity;
        this.knots.set(letter.id, knot);
      }
      knot.letter = letter;
      knot.hidden = letter.id === hiddenId;
      knot.slot = slotIndex;
      const slot = this.slots[slotIndex];
      knot.group.position.copy(slot);
      // Each knot turns its face to the viewer standing in the middle.
      knot.group.rotation.y = Math.atan2(-slot.x, -slot.z);
      this.anchor.add(knot.group);
    });
  }

  setLook(index: number) {
    this.lookIndex = index;
    const look = looks[index];
    const uniforms = this.grade.uniforms;
    uniforms.uSat.value = look.saturation;
    uniforms.uCon.value = look.contrast;
    uniforms.uBri.value = look.brightness;
    uniforms.uSepia.value = look.sepia;
    uniforms.uVig.value = look.vignette;
    uniforms.uGrain.value = look.grain;
    uniforms.uTintMode.value = look.tintMode;
    uniforms.uTintTop.value.set(...look.tintTop);
    uniforms.uTintBottom.value.set(...look.tintBottom);
    uniforms.uGlow.value.set(...look.glow);
    uniforms.uGlowAt.value.set(...look.glowAt);
    uniforms.uBloom.value = look.bloom;
    uniforms.uRays.value = look.rays;
    uniforms.uSunAt.value.set(...look.sunAt);
    uniforms.uRayColor.value.set(...look.rayColor);
    uniforms.uFrame.value = look.frame;
    uniforms.uAutumn.value = look.autumn;
    uniforms.uAmount.value = look.amount;
    this.sun.color.setHex(look.light);
    this.sun.intensity = look.lightIntensity;
    this.hemi.intensity = index === 2 ? 0.6 : 1.1;
    for (const material of this.paperMaterials) material.emissiveIntensity = look.paperGlow;
  }

  /** Starts the scene over the camera image, or over the stand-in courtyard when there is none. */
  start(video: HTMLVideoElement | null) {
    this.mode = video ? 'camera' : 'scenery';
    this.scenery.visible = !video;
    if (video) {
      this.videoTexture = new THREE.VideoTexture(video);
      this.videoTexture.colorSpace = THREE.SRGBColorSpace;
      const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
      this.paintTarget = new THREE.WebGLRenderTarget(Math.ceil(size.x / 2), Math.ceil(size.y / 2), { type: THREE.HalfFloatType });
      this.paintMaterial = new THREE.ShaderMaterial({
        vertexShader: screenVertex, fragmentShader: paintFragment, depthTest: false, depthWrite: false,
        uniforms: { tVideo: { value: this.videoTexture }, uScale: { value: new THREE.Vector2(1, 1) }, uStep: { value: new THREE.Vector2(0.004, 0.004) } },
      });
      this.paintScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.paintMaterial));
      this.backScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
        vertexShader: screenVertex, fragmentShader: copyFragment, depthTest: false, depthWrite: false,
        uniforms: {
          tPaint: { value: this.paintTarget.texture }, tVideo: { value: this.videoTexture }, uPaint: { value: 0.45 },
          uScale: this.paintMaterial.uniforms.uScale,
        },
      })));
      video.addEventListener('loadedmetadata', () => this.fitVideo());
      this.fitVideo();
    }
    this.placed = true;
    this.reveal();
  }

  /** WebXR: the browser shows the camera; the rack is placed where the floor is tapped. */
  async startXr(overlay: HTMLElement) {
    const xr = navigator.xr;
    if (!xr) throw new Error('WebXR unavailable');
    const session = await xr.requestSession('immersive-ar', {
      requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay'], domOverlay: { root: overlay },
    });
    this.mode = 'xr';
    this.placed = false;
    this.anchor.visible = false;
    this.scenery.visible = false;
    this.veil.visible = true;
    // The phone camera's field of view is not known in advance; the veil is made large enough for any.
    this.veil.scale.multiplyScalar(2);
    this.renderer.xr.enabled = true;
    this.renderer.xr.setReferenceSpaceType('local');
    await this.renderer.xr.setSession(session);
    const viewer = await session.requestReferenceSpace('viewer');
    this.hitSource = (await session.requestHitTestSource?.({ space: viewer })) ?? null;
    this.controller = this.renderer.xr.getController(0);
    this.controller.addEventListener('select', () => this.onXrSelect());
    this.scene.add(this.controller);
    session.addEventListener('end', () => {
      this.hitSource = null;
      this.events.onXrEnd();
    });
  }

  private onXrSelect() {
    if (!this.placed) {
      if (!this.reticle.visible) return;
      const hit = new THREE.Vector3().setFromMatrixPosition(this.reticle.matrix);
      const viewer = new THREE.Vector3().setFromMatrixPosition(this.camera.matrixWorld);
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
      // The threads hang around and above where the viewer stands, at the height of the tapped floor.
      this.anchor.position.set(viewer.x, hit.y, viewer.z);
      // With a compass, bearing 0 of the threads points north, so everyone sees them in the same directions.
      const facing = Math.atan2(-forward.x, -forward.z);
      const heading = this.compassAlpha === null ? null : THREE.MathUtils.degToRad(360 - this.compassAlpha);
      this.anchor.rotation.set(0, heading === null ? facing : facing + heading, 0);
      this.anchor.visible = true;
      this.reticle.visible = false;
      this.placed = true;
      this.reveal();
      for (const knot of this.knots.values()) knot.appear = this.timer.getElapsed() + 0.3 + Math.random() * 0.6;
      this.events.onPlaced();
      return;
    }
    if (!this.controller || this.held) return;
    const rotation = new THREE.Matrix4().extractRotation(this.controller.matrixWorld);
    this.raycaster.ray.origin.setFromMatrixPosition(this.controller.matrixWorld);
    this.raycaster.ray.direction.set(0, 0, -1).applyMatrix4(rotation);
    const id = this.hitKnot();
    if (id) this.events.onKnot(id);
  }

  /** Atmosphere on start: the image takes on the look and the cords fade in, knots tied one after another. */
  private reveal() {
    const from = this.atmosphere;
    this.animate(2200, t => {
      this.atmosphere = from + (1 - from) * ease.inOut(t);
      const opacity = ease.out(span(t, 0.2, 0.8));
      for (const material of this.fadeMaterials) material.opacity = opacity;
    }, () => {
      this.revealed = true;
      for (const material of this.fadeMaterials) {
        material.transparent = false;
        material.opacity = 1;
      }
    });
  }

  private animate(duration: number, update: (t: number) => void, done?: () => void) {
    return new Promise<void>(resolve => {
      this.tweens.push({ start: this.timer.getElapsed(), duration: duration / 1000, update, done: () => { done?.(); resolve(); } });
    });
  }

  /**
   * Compass reading as an absolute alpha (degrees counter-clockwise from north, like `deviceorientationabsolute`).
   * The difference to the phone's relative heading is smoothed, and the threads are turned to face north.
   */
  setCompass(absoluteAlpha: number) {
    this.compassAlpha = absoluteAlpha;
    if (this.mode === 'xr' || this.lastAlpha === null) return;
    const sample = THREE.MathUtils.euclideanModulo(absoluteAlpha - this.lastAlpha + 180, 360) - 180;
    if (this.northOffset === null) {
      this.northOffset = sample;
      this.anchor.rotation.y = 0;
      this.aligned = true;
    } else {
      this.northOffset += (THREE.MathUtils.euclideanModulo(sample - this.northOffset + 180, 360) - 180) * 0.05;
    }
  }

  /** Phone orientation (degrees) drives the view; without a compass the threads are set around the first heading. */
  setOrientation(relativeAlpha: number, beta: number, gamma: number, screenAngle: number) {
    this.lastAlpha = relativeAlpha;
    const alpha = relativeAlpha + (this.northOffset ?? 0);
    const euler = new THREE.Euler(THREE.MathUtils.degToRad(beta), THREE.MathUtils.degToRad(alpha), -THREE.MathUtils.degToRad(gamma), 'YXZ');
    const quaternion = new THREE.Quaternion().setFromEuler(euler);
    quaternion.multiply(new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)));
    quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -THREE.MathUtils.degToRad(screenAngle)));
    this.camera.quaternion.copy(quaternion);
    this.sensor = true;
    if (!this.aligned) {
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion);
      this.anchor.rotation.y = Math.atan2(-forward.x, -forward.z);
      this.aligned = true;
    }
  }

  /** Without a motion sensor: drag to look around. */
  turn(dx: number, dy: number) {
    const perPixel = THREE.MathUtils.degToRad(this.camera.fov) / (this.container.clientHeight || 800);
    this.yaw += dx * perPixel;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * perPixel, -1, 0.9);
    this.camera.rotation.set(this.pitch, this.yaw, 0);
  }

  /** Turns the view (without a motion sensor) to face a letter's rack. */
  face(letterId: string) {
    const knot = this.knots.get(letterId);
    if (!knot || this.mode === 'xr' || this.sensor) return;
    const position = knot.group.getWorldPosition(new THREE.Vector3());
    const yaw = Math.atan2(-position.x, -position.z);
    const pitch = Math.atan2(position.y, Math.hypot(position.x, position.z));
    const fromYaw = this.yaw;
    const fromPitch = this.pitch;
    const delta = THREE.MathUtils.euclideanModulo(yaw - fromYaw + Math.PI, Math.PI * 2) - Math.PI;
    return this.animate(700, t => {
      const k = ease.inOut(t);
      this.yaw = fromYaw + delta * k;
      this.pitch = fromPitch + (pitch - fromPitch) * k;
      this.camera.rotation.set(this.pitch, this.yaw, 0);
    });
  }

  /** The letter id of the knot under a screen point, if any. */
  pick(clientX: number, clientY: number) {
    if (this.held) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const point = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(point, this.camera);
    return this.hitKnot();
  }

  private hitKnot() {
    const targets = [...this.knots.values()].filter(knot => !knot.hidden && knot.group.visible).map(knot => knot.hit);
    const hit = this.raycaster.intersectObjects(targets, false)[0];
    return (hit?.object.userData.letterId as string | undefined) ?? null;
  }

  private heldPose() {
    const position = new THREE.Vector3(0, 0.035, -HELD_DISTANCE).applyMatrix4(this.camera.matrixWorld);
    const quaternion = new THREE.Quaternion();
    this.camera.matrixWorld.decompose(new THREE.Vector3(), quaternion, new THREE.Vector3());
    return { position, quaternion };
  }

  /**
   * A sheet of paper that can really fold: accordion pleats across (each pleat catching the light differently),
   * then the top folding over toward the viewer. Paper in hand is drawn after the look is applied, so its ink stays crisp.
   */
  private paperMesh(source: HTMLCanvasElement): Paper {
    const texture = textureOf(source);
    this.disposables.push(texture);
    const geometry = new THREE.PlaneGeometry(PAPER_WIDTH, PAPER_HEIGHT, PLEATS * 8, 16);
    const rest = Float32Array.from(geometry.getAttribute('position').array);
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    const material = new THREE.MeshStandardMaterial({
      map: texture, emissiveMap: texture, side: THREE.DoubleSide, roughness: 0.85, emissive: 0xffffff, emissiveIntensity: 0.55, transparent: true,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 5;
    (this.mode === 'xr' ? this.scene : this.handScene).add(mesh);
    const panel = PAPER_WIDTH / PLEATS;
    const crease = (0.5 - FLAP) * PAPER_HEIGHT;
    const fold = (pleat: number, flap: number) => {
      const across = panel * Math.cos(pleat * PLEAT_ANGLE);
      const depth = panel * Math.sin(pleat * PLEAT_ANGLE);
      const turn = flap * Math.PI * 0.97;
      for (let index = 0; index < position.count; index++) {
        const x0 = rest[index * 3];
        const y0 = rest[index * 3 + 1];
        const along = Math.min(PLEATS - 1e-6, (x0 / PAPER_WIDTH + 0.5) * PLEATS);
        const pleatIndex = Math.floor(along);
        const within = along - pleatIndex;
        let y = y0;
        let z = (pleatIndex % 2 === 0 ? within : 1 - within) * depth - depth / 2;
        if (y0 > crease) {
          const reach = y0 - crease;
          y = crease + reach * Math.cos(turn);
          z += reach * Math.sin(turn) + flap * 0.004;
        }
        position.setXYZ(index, along * across - (PLEATS * across) / 2, y, z);
      }
      position.needsUpdate = true;
      geometry.computeVertexNormals();
    };
    fold(0, 0);
    return { mesh, material, fold };
  }

  /** Where a knot's folded strip hangs: its centre and turn, in the world. */
  private stripPose(knot: Knot) {
    const position = knot.strip.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, STRIP_DROP * KNOT_SCALE * this.anchor.scale.x, 0));
    const quaternion = knot.strip.getWorldQuaternion(new THREE.Quaternion());
    return { position, quaternion };
  }

  /** Moves paper along an arc between two poses, turning once around its length on the way. */
  private flight(paper: Paper, from: { position: THREE.Vector3; quaternion: THREE.Quaternion }, to: () => { position: THREE.Vector3; quaternion: THREE.Quaternion },
    fromScale: number, toScale: number, duration: number) {
    const turn = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    return this.animate(duration, t => {
      const end = to();
      const k = ease.inOut(t);
      const lift = Math.min(0.35, 0.12 + from.position.distanceTo(end.position) * 0.12);
      const middle = from.position.clone().lerp(end.position, 0.5).add(new THREE.Vector3(0, lift, 0));
      paper.mesh.position.set(0, 0, 0)
        .addScaledVector(from.position, (1 - k) ** 2).addScaledVector(middle, 2 * k * (1 - k)).addScaledVector(end.position, k * k);
      paper.mesh.quaternion.slerpQuaternions(from.quaternion, end.quaternion, k).multiply(turn.setFromAxisAngle(up, Math.PI * 2 * k));
      paper.mesh.scale.setScalar(fromScale + (toScale - fromScale) * k);
    });
  }

  /** Untying: the band loosens with a glint, the strip comes off the thread to the viewer, then unfolds: the top, then the pleats. */
  async untie(letterId: string) {
    const knot = this.knots.get(letterId);
    if (!knot || this.held) return;
    const at = knot.group.getWorldPosition(new THREE.Vector3());
    this.sparkle(at);
    this.halo(at, 0.35);
    await this.animate(420, t => {
      knot.band.scale.setScalar(Math.max(0.001, 1 - ease.out(t)));
      knot.band.rotation.z = -0.13 + ease.out(t) * 1.6;
    });
    const paper = this.paperMesh(paperCanvas(knot.letter, knot.number));
    paper.fold(1, 1);
    const start = this.stripPose(knot);
    const scale = this.anchor.scale.x * KNOT_SCALE;
    paper.mesh.position.copy(start.position);
    paper.mesh.quaternion.copy(start.quaternion);
    paper.mesh.scale.setScalar(scale);
    knot.strip.visible = false;
    this.held = { letterId, paper, follow: false };
    await this.flight(paper, start, () => this.heldPose(), scale, 1, 1100);
    if (this.held?.paper !== paper) return;
    this.held.follow = true;
    await this.animate(1100, t => paper.fold(1 - ease.inOut(span(t, 0.35, 1)), 1 - ease.inOut(span(t, 0, 0.45))));
  }

  /** Tying it back: the paper folds in hand, flies back to its place on the thread and is tied again. */
  async retie() {
    const held = this.held;
    if (!held) return;
    const knot = this.knots.get(held.letterId);
    await this.animate(1000, t => held.paper.fold(ease.inOut(span(t, 0, 0.6)), ease.inOut(span(t, 0.5, 1))));
    held.follow = false;
    if (knot) {
      const from = { position: held.paper.mesh.position.clone(), quaternion: held.paper.mesh.quaternion.clone() };
      await this.flight(held.paper, from, () => this.stripPose(knot), 1, this.anchor.scale.x * KNOT_SCALE, 1000);
      knot.strip.visible = true;
      this.tieKnot(knot, 0.35);
    }
    this.dropPaper(held.paper.mesh);
    this.held = null;
  }

  /** The knot forms: the band wraps around the strip, light blooms, the slip swings. */
  private tieKnot(knot: Knot, glow: number) {
    const at = knot.group.getWorldPosition(new THREE.Vector3());
    knot.band.scale.setScalar(0.001);
    this.sparkle(at, glow > 0.4 ? 28 : 18);
    this.halo(at, glow);
    this.sway = 3.5;
    return this.animate(650, t => {
      knot.band.scale.setScalar(Math.max(0.001, ease.back(t)));
      knot.band.rotation.z = -0.13 + (1 - ease.out(t)) * 2.6;
    });
  }

  /** The letter in hand was deleted: the paper simply goes away. */
  discardHeld() {
    if (!this.held) return;
    this.dropPaper(this.held.paper.mesh);
    this.held = null;
  }

  private dropPaper(mesh: THREE.Mesh) {
    mesh.removeFromParent();
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  }

  /** The free place on the threads closest to where the viewer is looking. */
  slotInView(): number | null {
    const used = new Set([...this.knots.values()].map(knot => knot.slot));
    const eye = new THREE.Vector3().setFromMatrixPosition(this.camera.matrixWorld);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.getWorldQuaternion(new THREE.Quaternion()));
    let best: number | null = null;
    let closest = -Infinity;
    this.slots.forEach((slot, index) => {
      if (used.has(index)) return;
      const toward = this.anchor.localToWorld(slot.clone()).sub(eye).normalize().dot(forward);
      if (toward > closest) {
        closest = toward;
        best = index;
      }
    });
    return best;
  }

  /**
   * A freshly written letter is tied right in front of the viewer: folded in hand, lengthwise and then into a strip,
   * lifted to the thread where they are looking, and tied there with a small burst of light.
   */
  async tie(letter: Letter, letters: Letter[], placeName: string, chosen: number | null) {
    const slot = letter.arSlot ?? chosen;
    if (slot !== null) this.tiedAt.set(letter.id, slot);
    this.setLetters(letters, letter.id);
    const knot = this.knots.get(letter.id);
    const paper = this.paperMesh(writtenCanvas(letter.content, placeName));
    const pose = this.heldPose();
    paper.mesh.position.copy(pose.position);
    paper.mesh.quaternion.copy(pose.quaternion);
    paper.material.opacity = 0;
    this.held = { letterId: letter.id, paper, follow: true };
    // The written sheet settles in hand, then is folded: pleats across, and the top over.
    await this.animate(500, t => {
      paper.material.opacity = ease.out(t);
      paper.mesh.scale.setScalar(0.92 + 0.08 * ease.out(t));
    });
    paper.material.transparent = false;
    paper.material.needsUpdate = true;
    await this.animate(1600, t => paper.fold(ease.inOut(span(t, 0, 0.62)), ease.inOut(span(t, 0.55, 1))));
    this.held = null;
    if (knot) {
      const from = { position: paper.mesh.position.clone(), quaternion: paper.mesh.quaternion.clone() };
      await this.flight(paper, from, () => this.stripPose(knot), 1, this.anchor.scale.x * KNOT_SCALE, 1300);
    }
    this.dropPaper(paper.mesh);
    if (knot) {
      knot.hidden = false;
      knot.appear = -1;
      knot.group.scale.setScalar(KNOT_SCALE);
      await this.tieKnot(knot, 0.7);
    }
  }

  private frame(time: number, frame?: XRFrame) {
    this.timer.update(time);
    const delta = this.timer.getDelta();
    const now = this.timer.getElapsed();
    for (const tween of [...this.tweens]) {
      const t = Math.min(1, (now - tween.start) / tween.duration);
      tween.update(t);
      if (t >= 1) {
        this.tweens.splice(this.tweens.indexOf(tween), 1);
        tween.done?.();
      }
    }
    this.sway = Math.max(1, this.sway - delta * 0.8);
    for (const knot of this.knots.values()) {
      knot.group.visible = !knot.hidden;
      if (knot.appear === Infinity) knot.group.scale.setScalar(0.001);
      else if (knot.appear >= 0) {
        const t = span(now, knot.appear, knot.appear + 0.5);
        knot.group.scale.setScalar(Math.max(0.001, ease.back(t)) * KNOT_SCALE);
        if (t >= 1) knot.appear = -1;
      }
      knot.group.rotation.x = Math.sin(now * 1.3 + knot.phase) * 0.05 * this.sway;
      knot.group.rotation.z = Math.sin(now * 0.9 + knot.phase * 1.7) * 0.035 * this.sway;
    }
    if (this.held?.follow) {
      const pose = this.heldPose();
      this.held.paper.mesh.position.copy(pose.position);
      this.held.paper.mesh.quaternion.copy(pose.quaternion);
    }
    this.handLight.position.copy(this.camera.localToWorld(new THREE.Vector3(-0.5, 0.9, 0.6)));
    this.handLight.target.position.copy(this.camera.localToWorld(new THREE.Vector3(0, 0, -HELD_DISTANCE)));
    this.grade.uniforms.uMix.value = this.atmosphere;
    this.grade.uniforms.uTime.value = now;
    this.drift(now, delta);

    if (frame && this.hitSource && !this.placed) {
      const space = this.renderer.xr.getReferenceSpace();
      const hit = space ? frame.getHitTestResults(this.hitSource)[0]?.getPose(space) : undefined;
      this.reticle.visible = !!hit;
      if (hit) this.reticle.matrix.fromArray(hit.transform.matrix);
      if (!!hit !== this.floorFound) {
        this.floorFound = !!hit;
        this.events.onFloor(this.floorFound);
      }
    }

    if (now - this.hintTimer > 0.25) {
      this.hintTimer = now;
      this.updateHints();
    }

    if (this.renderer.xr.isPresenting) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.camera.updateMatrixWorld();
    if (this.mode === 'camera' && this.paintTarget) {
      this.renderer.setRenderTarget(this.paintTarget);
      this.renderer.render(this.paintScene, this.flat);
    }
    this.renderer.setRenderTarget(this.target);
    this.renderer.autoClear = false;
    this.renderer.setClearColor(0x1e1410, 1);
    this.renderer.clear();
    if (this.mode === 'camera') this.renderer.render(this.backScene, this.flat);
    this.renderer.clearDepth();
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.gradeScene, this.flat);
    if (this.handScene.children.length) {
      this.renderer.clearDepth();
      this.renderer.render(this.handScene, this.camera);
    }
  }

  /** Lights twinkle, leaves fall and turn, small lights wander; all come in with the atmosphere. */
  private drift(now: number, delta: number) {
    const shown = this.placed ? this.atmosphere : 0;
    for (const material of this.sparkMaterials) {
      material.uniforms.uTime.value = now;
      if (material.uniforms.uSize.value > 0.045) material.uniforms.uOpacity.value = shown * (material.uniforms.uSize.value > 0.1 ? 1.25 : 0.9);
    }
    if (this.leaves) {
      (this.leaves.material as THREE.MeshBasicMaterial).opacity = shown * 0.9;
      const dummy = new THREE.Object3D();
      this.leafState.forEach((leaf, index) => {
        leaf.position.y -= leaf.speed * delta;
        leaf.position.x += Math.sin(now * 0.7 + leaf.phase) * 0.12 * delta;
        leaf.position.z += Math.cos(now * 0.5 + leaf.phase) * 0.1 * delta;
        if (leaf.position.y < 0) leaf.position.copy(this.driftStart(2.6 + Math.random() * 0.5));
        dummy.position.copy(leaf.position);
        dummy.rotation.set(now * leaf.spin.x + leaf.phase, now * leaf.spin.y, now * leaf.spin.z);
        dummy.updateMatrix();
        this.leaves?.setMatrixAt(index, dummy.matrix);
      });
      this.leaves.instanceMatrix.needsUpdate = true;
    }
    if (this.motes) {
      const position = this.motes.geometry.getAttribute('position') as THREE.BufferAttribute;
      this.moteVelocity.forEach((velocity, index) => {
        let x = position.getX(index) + (velocity.x + Math.sin(now * 0.4 + index) * 0.02) * delta;
        let y = position.getY(index) + velocity.y * delta;
        let z = position.getZ(index) + (velocity.z + Math.cos(now * 0.3 + index) * 0.02) * delta;
        if (y > 2.9 || y < 0.4 || Math.hypot(x, z) > 4.6) [x, y, z] = this.driftStart(0.6 + Math.random() * 2).toArray();
        position.setXYZ(index, x, y, z);
      });
      position.needsUpdate = true;
    }
  }

  private updateHints() {
    let left = 0;
    let right = 0;
    if (this.placed) {
      const inverse = this.camera.matrixWorldInverse;
      for (const knot of this.knots.values()) {
        if (knot.hidden) continue;
        const local = knot.group.getWorldPosition(new THREE.Vector3()).applyMatrix4(inverse);
        const ndc = local.clone().applyMatrix4(this.camera.projectionMatrix);
        if (local.z < 0 && Math.abs(ndc.x) <= 1.05) continue;
        if (local.x < 0) left += 1; else right += 1;
      }
    }
    if (left !== this.hints.left || right !== this.hints.right) {
      this.hints = { left, right };
      this.events.onHints(left, right);
    }
  }

  async dispose() {
    this.resizeObserver.disconnect();
    this.renderer.setAnimationLoop(null);
    await this.renderer.xr.getSession()?.end().catch(() => undefined);
    [this.scene, this.handScene].forEach(root => root.traverse(object => {
      const mesh = object as THREE.Mesh;
      mesh.geometry?.dispose();
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
      (Array.isArray(material) ? material : material ? [material] : []).forEach(item => item.dispose());
    }));
    this.disposables.forEach(item => item.dispose());
    this.washiTexture.dispose();
    this.bandTexture.dispose();
    this.glowTexture.dispose();
    this.leafTexture.dispose();
    this.frameTexture.dispose();
    this.paintTarget?.dispose();
    this.videoTexture?.dispose();
    this.target.dispose();
    this.grade.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
