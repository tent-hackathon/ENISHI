/**
 * L3 — GEB
 * Input: 置き手紙（書き手、日付、本文）と結び所の番号、書いている本文。
 * Output: AR の中で使う絵（開いたおみくじ風の紙、結びの紙の尾、和紙、書いた紙、灯りの光、花びら）を描いた canvas と、漢数字の番号。
 * Pos: [L2](L2.md) 置き手紙の AR 表示（検討中の試作）。LetterLensScene.ts が紙の見た目に使う。
 * Effects/Dependencies: ブラウザーの canvas に描くだけ。通信・保存はしない。
 */
import type { Letter } from '../shared/contracts';

export const ink = {
  washi: '#FBF6EA',
  washiDeep: '#F1E7D2',
  kinari: '#FFFDF7',
  shu: '#B5352A',
  sumi: '#2B2422',
  sumiSoft: '#6B5E57',
  fold: '#E4D8C0',
};

export const minchoStack = '"Hiragino Mincho ProN", "Yu Mincho", YuMincho, "Noto Serif JP", "Noto Serif CJK JP", serif';

const digits = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

/** 1 → 一, 12 → 十二, 30 → 三十: the way an omikuji is numbered. */
export function kanjiNumber(value: number) {
  if (value < 10) return digits[value];
  if (value < 100) return `${value >= 20 ? digits[Math.floor(value / 10)] : ''}十${value % 10 ? digits[value % 10] : ''}`;
  return String(value);
}

/** Oldest first, so a letter keeps its number as new ones are tied. */
export function letterNumbers(letters: Letter[]) {
  const numbers = new Map<string, number>();
  [...letters].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).forEach((letter, index) => numbers.set(letter.id, index + 1));
  return numbers;
}

export function hash(text: string) {
  let value = 2166136261;
  for (const character of text) {
    value ^= character.codePointAt(0) ?? 0;
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

function seeded(seed: number) {
  let state = seed || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) % 10000) / 10000;
  };
}

function canvas(width: number, height: number) {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  const context = element.getContext('2d');
  if (!context) throw new Error('canvas unavailable');
  return { element, context };
}

/** Washi: warm paper with faint fibres. */
function washi(context: CanvasRenderingContext2D, width: number, height: number, seed: number, base = ink.washi) {
  context.fillStyle = base;
  context.fillRect(0, 0, width, height);
  const random = seeded(seed);
  context.lineCap = 'round';
  for (let index = 0; index < (width * height) / 900; index++) {
    const x = random() * width;
    const y = random() * height;
    const length = 6 + random() * 22;
    const angle = random() * Math.PI;
    context.strokeStyle = `rgba(150, 120, 80, ${0.04 + random() * 0.06})`;
    context.lineWidth = 0.6 + random() * 1.2;
    context.beginPath();
    context.moveTo(x, y);
    context.quadraticCurveTo(x + Math.cos(angle) * length * 0.5 + (random() - 0.5) * 6, y + Math.sin(angle) * length * 0.5,
      x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    context.stroke();
  }
}

/** Splits Japanese text into lines that fit, keeping 、。 off the start of a line. */
function wrap(context: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const character of Array.from(paragraph)) {
      if (context.measureText(line + character).width > width && line && !'、。」）！？'.includes(character)) {
        lines.push(line);
        line = character;
      } else line += character;
    }
    lines.push(line);
  }
  return lines;
}

function seal(context: CanvasRenderingContext2D, x: number, y: number, size: number, character: string) {
  context.save();
  context.translate(x, y);
  context.rotate(-0.12);
  context.strokeStyle = ink.shu;
  context.lineWidth = size * 0.08;
  context.strokeRect(-size / 2, -size / 2, size, size);
  context.fillStyle = ink.shu;
  context.font = `700 ${size * 0.56}px ${minchoStack}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(character, 0, size * 0.03);
  context.restore();
}

function shortDate(iso: string) {
  const date = new Date(iso);
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

export const PAPER_RATIO = 1.42;

/** An untied letter laid flat: numbered header, the writer's seal, the text in ink. */
export function paperCanvas(letter: Letter, number: number) {
  const width = 600;
  const height = Math.round(width * PAPER_RATIO);
  const { element, context } = canvas(width, height);
  washi(context, width, height, hash(letter.id));
  context.strokeStyle = ink.shu;
  context.lineWidth = 6;
  context.strokeRect(14, 14, width - 28, height - 28);
  context.lineWidth = 2;
  context.strokeRect(26, 26, width - 52, height - 52);

  context.fillStyle = ink.washiDeep;
  context.fillRect(28, 28, width - 56, 104);
  context.strokeRect(26, 26, width - 52, 108);
  context.fillStyle = ink.shu;
  context.font = `500 28px ${minchoStack}`;
  context.textBaseline = 'middle';
  context.fillText(`第${kanjiNumber(number)}番`, 50, 80);
  context.fillStyle = ink.sumi;
  context.font = `700 44px ${minchoStack}`;
  context.textAlign = 'center';
  context.fillText('置 き 手 紙', width / 2 + 10, 82);
  context.textAlign = 'left';
  seal(context, width - 82, 80, 62, Array.from(letter.nickname)[0] ?? '縁');

  context.fillStyle = ink.sumi;
  context.font = `700 36px ${minchoStack}`;
  context.textBaseline = 'alphabetic';
  context.fillText(letter.nickname, 56, 200);
  context.fillStyle = ink.sumiSoft;
  context.font = `400 24px ${minchoStack}`;
  context.fillText(shortDate(letter.createdAt), 56, 240);

  context.fillStyle = ink.sumi;
  context.font = `400 34px ${minchoStack}`;
  const lines = wrap(context, letter.content, width - 112).slice(0, 13);
  lines.forEach((line, index) => context.fillText(line, 56, 310 + index * 52));

  context.fillStyle = ink.sumiSoft;
  context.font = `400 22px ${minchoStack}`;
  context.fillText(`返信 ${letter.replyCount}件`, 56, height - 56);
  return element;
}

/** A letter being tied: the text just written, before it has a number. */
export function writtenCanvas(content: string, placeName: string) {
  const width = 600;
  const height = Math.round(width * PAPER_RATIO);
  const { element, context } = canvas(width, height);
  washi(context, width, height, hash(content));
  context.strokeStyle = ink.shu;
  context.lineWidth = 6;
  context.strokeRect(14, 14, width - 28, height - 28);
  context.fillStyle = ink.shu;
  context.font = `700 30px ${minchoStack}`;
  context.fillText(`${placeName}に結ぶ`, 56, 96);
  context.fillStyle = ink.sumi;
  context.font = `400 36px ${minchoStack}`;
  wrap(context, content, width - 112).slice(0, 14).forEach((line, index) => context.fillText(line, 56, 180 + index * 56));
  return element;
}

/** The lower tail of a knot: its number written downwards, and a small vermilion seal. */
export function knotTailCanvas(number: number, seed: number) {
  const { element, context } = canvas(96, 352);
  washi(context, 96, 352, seed, ink.kinari);
  context.fillStyle = ink.sumi;
  context.font = `500 40px ${minchoStack}`;
  context.textAlign = 'center';
  context.textBaseline = 'top';
  Array.from(kanjiNumber(number)).forEach((character, index) => context.fillText(character, 48, 26 + index * 44));
  context.fillStyle = ink.shu;
  context.fillRect(36, 290, 24, 24);
  return element;
}

export function washiCanvas(seed: number, base = ink.kinari) {
  const { element, context } = canvas(128, 128);
  washi(context, 128, 128, seed, base);
  return element;
}

/** A soft round light: bright core fading to black, for additive blending (string lights, floating lights). */
export function glowCanvas() {
  const { element, context } = canvas(128, 128);
  context.fillStyle = '#000';
  context.fillRect(0, 0, 128, 128);
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.12, 'rgba(255, 244, 225, 0.9)');
  gradient.addColorStop(0.35, 'rgba(255, 214, 170, 0.28)');
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  return element;
}

/** Traces a maple leaf (seven pointed lobes and a stem) around (x, y), pointing up. */
function maplePath(context: CanvasRenderingContext2D, x: number, y: number, size: number, rotation: number) {
  const tips = [[-90, 1], [-50, 0.86], [-130, 0.86], [-12, 0.66], [-168, 0.66], [28, 0.42], [-208, 0.42]] as const;
  const points: [number, number][] = [];
  const ordered = [...tips].sort((a, b) => a[0] - b[0]);
  ordered.forEach(([angle, length], index) => {
    const next = ordered[index + 1];
    points.push([angle, length]);
    if (next) points.push([(angle + next[0]) / 2, 0.36]);
  });
  context.save();
  context.translate(x, y);
  context.rotate(rotation);
  context.beginPath();
  context.moveTo(0, size * 0.12);
  for (const [angle, length] of points) {
    const radians = (angle * Math.PI) / 180;
    context.lineTo(Math.cos(radians) * size * 0.5 * length, Math.sin(radians) * size * 0.5 * length);
  }
  context.closePath();
  context.fill();
  context.fillRect(-size * 0.015, 0, size * 0.03, size * 0.32);
  context.restore();
}

/** A single maple leaf in light grey, tinted per leaf when drawn (red, orange, gold). */
export function mapleCanvas() {
  const { element, context } = canvas(96, 96);
  context.fillStyle = '#F4F0EC';
  maplePath(context, 48, 52, 86, 0);
  context.strokeStyle = 'rgba(120, 90, 80, 0.35)';
  context.lineWidth = 1.5;
  for (const angle of [-90, -50, -130, -12, -168]) {
    const radians = (angle * Math.PI) / 180;
    context.beginPath();
    context.moveTo(48, 52);
    context.lineTo(48 + Math.cos(radians) * 34, 52 + Math.sin(radians) * 34);
    context.stroke();
  }
  return element;
}

/**
 * Out-of-focus maple branches reaching into the top corners of the view, like the foreground of a painting.
 * Drawn small so that, stretched over the screen, the leaves look softly blurred.
 */
export function mapleFrameCanvas() {
  const { element, context } = canvas(180, 390);
  const random = seeded(4242);
  const colours = ['#B3261E', '#C8321E', '#E0552A', '#F07A2C', '#F4A23A', '#E8C04A', '#D0411F'];
  for (const [cornerX, direction] of [[0, 1], [180, -1]] as const) {
    context.strokeStyle = 'rgba(70, 40, 30, 0.75)';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(cornerX, 0);
    context.quadraticCurveTo(cornerX + direction * 40, 30, cornerX + direction * 70, 34);
    context.moveTo(cornerX, 46);
    context.quadraticCurveTo(cornerX + direction * 24, 58, cornerX + direction * 48, 86);
    context.stroke();
    for (let index = 0; index < 70; index++) {
      const reach = random() ** 1.6;
      const x = cornerX + direction * reach * 92;
      const y = (random() ** 1.3) * (118 - reach * 70);
      context.fillStyle = colours[Math.floor(random() * colours.length)];
      context.globalAlpha = 0.75 + random() * 0.25;
      maplePath(context, x, y, 14 + random() * 18, random() * Math.PI * 2);
    }
    context.globalAlpha = 1;
  }
  return element;
}
