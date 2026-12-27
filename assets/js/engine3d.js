/* AEGIS NEXUS — a small dependency-free 3D stage on canvas 2D.

   Handles the parts every scene needs and none should repeat: rotation and
   perspective, theme colours, pixel density, drag and arrow-key rotation, and
   above all when NOT to draw. The loop runs only at Full motion, on screen, in
   a visible tab. At Calm and Off a scene is a still frame that redraws only
   when the visitor moves it or its data changes. */

import { root, motionLevel, lowPower, coarseOrSmall } from './core.js?v=32.0.0';

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const TOKENS = ['canvas', 'surface-1', 'surface-2', 'surface-3', 'border', 'border-strong', 'secure', 'cyan', 'incident', 'violet-text', 'evidence', 'text-1', 'text-2', 'text-3'];

function readPalette() {
  const style = getComputedStyle(root);
  const out = {};
  TOKENS.forEach((name) => {
    const hex = style.getPropertyValue(`--${name}`).trim().replace('#', '');
    out[name] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) || 0);
  });
  return out;
}

export const rgba = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
export const mix = (a, b, t) => [0, 1, 2].map((i) => lerp(a[i], b[i], t));

export class Stage {
  constructor(canvas, options) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.draw = options.draw;
    this.onTap = options.onTap;
    this.onHover = options.onHover;
    this.yaw = options.yaw ?? 0;
    this.pitch = options.pitch ?? 0.3;
    this.pitchRange = options.pitchRange ?? [-1.2, 1.2];
    this.spin = options.spin ?? 0;
    this.distance = options.distance ?? 4;
    this.target = null;
    this.dragging = false;
    this.visible = false;
    this.frame = 0;
    this.last = 0;
    this.time = 0;
    this.palette = readPalette();

    new ResizeObserver(() => this.resize()).observe(canvas);
    new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      this.wake();
    }, { rootMargin: '80px' }).observe(canvas);
    document.addEventListener('visibilitychange', () => this.wake());
    document.addEventListener('aegis:motion', () => this.wake());
    document.addEventListener('aegis:theme', () => { this.palette = readPalette(); this.wake(); });
    this.bindPointer();
  }

  /* Continuous drawing also stays off on touch, small and low-power devices,
     even if Full was chosen there. The scene can still be turned by hand. */
  get animated() { return motionLevel() === 'full' && !lowPower && !coarseOrSmall(); }

  resize() {
    const box = this.canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.w = box.width;
    this.h = box.height;
    this.canvas.width = Math.round(box.width * ratio);
    this.canvas.height = Math.round(box.height * ratio);
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    // Setting the size clears the bitmap, so repaint in the same frame.
    this.paint(0);
  }

  /* Ask for a frame. Continuous scenes keep asking; still ones stop after one. */
  wake() {
    if (this.frame || document.hidden || !this.visible) return;
    this.last = 0;
    this.frame = requestAnimationFrame((now) => this.tick(now));
  }

  tick(now) {
    this.frame = 0;
    if (document.hidden || !this.visible) return;
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0.016;
    this.last = now;
    if (this.animated) {
      this.time += dt;
      if (!this.dragging && !this.target) this.yaw += this.spin * dt;
    }
    if (this.target) {
      const k = this.animated ? 1 - Math.exp(-5 * dt) : 1;
      this.yaw = lerp(this.yaw, this.target.yaw, k);
      this.pitch = lerp(this.pitch, this.target.pitch, k);
      if (!this.target.hold && Math.abs(this.yaw - this.target.yaw) + Math.abs(this.pitch - this.target.pitch) < 0.002) this.target = null;
    }
    this.paint(dt);
    if (this.animated) this.frame = requestAnimationFrame((next) => this.tick(next));
  }

  paint(dt) {
    if (!this.w) return;
    this.cy = Math.cos(this.yaw); this.sy = Math.sin(this.yaw);
    this.cp = Math.cos(this.pitch); this.sp = Math.sin(this.pitch);
    this.ctx.clearRect(0, 0, this.w, this.h);
    this.draw(this, this.ctx, dt);
  }

  /* Turn to a given view, taking the short way round. */
  lookAt(yaw, pitch, hold = false) {
    const turn = Math.PI * 2;
    this.yaw = ((this.yaw - yaw + Math.PI) % turn + turn) % turn - Math.PI + yaw;
    this.target = { yaw, pitch, hold };
    this.wake();
  }

  rotate(x, y, z) {
    const x1 = x * this.cy + z * this.sy;
    const z1 = z * this.cy - x * this.sy;
    return [x1, y * this.cp - z1 * this.sp, y * this.sp + z1 * this.cp];
  }

  /* World point to screen: [x, y, depth, scale]. Positive depth is nearer. */
  project(x, y, z) {
    const r = this.rotate(x, y, z);
    const s = this.distance / (this.distance - r[2]);
    return [this.ox + r[0] * this.unit * s, this.oy - r[1] * this.unit * s, r[2], s];
  }

  bindPointer() {
    const c = this.canvas;
    let x = 0; let y = 0; let moved = 0;
    const local = (event) => {
      const box = c.getBoundingClientRect();
      return [event.clientX - box.left, event.clientY - box.top];
    };
    c.addEventListener('pointerdown', (event) => {
      if (event.button) return;
      this.dragging = true; moved = 0; x = event.clientX; y = event.clientY;
      c.setPointerCapture(event.pointerId);
    });
    c.addEventListener('pointermove', (event) => {
      if (!this.dragging) { this.onHover?.(...local(event)); return; }
      const dx = event.clientX - x; const dy = event.clientY - y;
      x = event.clientX; y = event.clientY; moved += Math.abs(dx) + Math.abs(dy);
      this.target = null;
      this.yaw += dx * 0.008;
      this.pitch = clamp(this.pitch + dy * 0.006, ...this.pitchRange);
      this.wake();
    });
    const end = (event) => {
      if (!this.dragging) return;
      this.dragging = false;
      if (event.type === 'pointerup' && moved < 6) this.onTap?.(...local(event));
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('pointerleave', () => this.onHover?.(-1e4, -1e4));
    c.addEventListener('keydown', (event) => {
      const step = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[event.key];
      if (!step) return;
      event.preventDefault();
      this.target = null;
      this.yaw += step[0];
      this.pitch = clamp(this.pitch + step[1], ...this.pitchRange);
      this.wake();
    });
  }
}

/* Fill a polygon of projected points. */
export function poly(ctx, points, fill, stroke, width = 1) {
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
}

const facing = (p) => (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[1][1] - p[0][1]) * (p[2][0] - p[0][0]) < 0;

/* A lit box standing on height y. Faces turned away are skipped. */
export function box(stage, ctx, [x, y, z], [w, h, d], colour, alpha = 1, edge = null) {
  const a = w / 2; const b = d / 2;
  const v = [[-a, 0, -b], [a, 0, -b], [a, 0, b], [-a, 0, b], [-a, h, -b], [a, h, -b], [a, h, b], [-a, h, b]]
    .map((p) => stage.project(x + p[0], y + p[1], z + p[2]));
  const dark = stage.palette.canvas;
  [[[3, 2, 6, 7], 0.42], [[1, 0, 4, 5], 0.42], [[2, 1, 5, 6], 0.62], [[0, 3, 7, 4], 0.62], [[7, 6, 5, 4], 0.95]].forEach(([ids, light]) => {
    const pts = ids.map((i) => v[i]);
    if (facing(pts)) poly(ctx, pts, rgba(mix(dark, colour, light), alpha), edge);
  });
}
export { facing };
