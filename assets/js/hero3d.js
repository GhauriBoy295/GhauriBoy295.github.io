/* AEGIS NEXUS — hero scene.

   A solid shield inside a network sphere, with the five documented case
   studies placed on the sphere. It is an index drawn in 3D, not telemetry: the
   only named points are the case studies, and the list beside it carries the
   same links for keyboard and assistive technology. */

import { $, $$ } from './core.js?v=32.1.0';
import { projectData, order } from './project-data.js?v=32.1.0';
import { Stage, rgba, mix, poly, facing } from './engine3d.js?v=32.1.0';

const TONE = { research: 'cyan', defence: 'secure', offensive: 'incident', development: 'violet-text' };
const PLACES = [[0.42, 0.35], [-0.3, 1.5], [0.55, 2.75], [-0.45, 3.95], [0.12, 5.15]];

const onSphere = (lat, lon) => [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)];

function fibonacci(count) {
  return Array.from({ length: count }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / count;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.399963;
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  });
}

/* Shield outline, anticlockwise from the top centre. */
const half = [[0, 0.6], [0.16, 0.54], [0.32, 0.47], [0.48, 0.44], [0.49, 0.18], [0.47, -0.06], [0.4, -0.27], [0.27, -0.46], [0.13, -0.59], [0, -0.67]];
const outline = [...half.map(([x, y]) => [-x, y]), ...half.slice(1, -1).reverse()];

function slerp(a, b, t) {
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
  const s = Math.sin(angle) || 1;
  const p = Math.sin((1 - t) * angle) / s; const q = Math.sin(t * angle) / s;
  const lift = 1 + 0.16 * Math.sin(Math.PI * t);
  return [0, 1, 2].map((i) => (a[i] * p + b[i] * q) * lift);
}

export function initHeroScene() {
  const canvas = $('#heroScene');
  if (!canvas) return;

  const dust = fibonacci(620);
  const mesh = fibonacci(84);
  const links = [];
  mesh.forEach((a, i) => mesh.forEach((b, j) => {
    if (j > i && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.42) links.push([a, b]);
  }));
  const cases = order.map((id, i) => ({ id, no: `0${i + 1}`, ...projectData[id], at: onSphere(...PLACES[i]), tone: TONE[projectData[id].classification] }));
  const routes = cases.map((c, i) => [c.at, cases[(i + 1) % cases.length].at]);
  const anchors = $$('.dossier-list a');
  let active = -1;

  function drawShield(stage, ctx, pal) {
    // The shield turns less than the sphere, so its face stays readable.
    const swing = Math.sin(stage.yaw) * 0.65;
    const c = Math.cos(swing); const s = Math.sin(swing);
    const at = (x, y, z) => {
      const X = x * c + z * s; const Z = z * c - x * s; const tilt = 0.12;
      const Y = y * Math.cos(tilt) - Z * Math.sin(tilt); const D = y * Math.sin(tilt) + Z * Math.cos(tilt);
      const k = 4 / (4 - D);
      return [stage.ox + X * stage.unit * k * 0.86, stage.oy - Y * stage.unit * k * 0.86, D];
    };
    const tone = pal.secure;
    const faces = [];
    const n = outline.length;
    for (let i = 0; i < n; i += 1) {
      const a = outline[i]; const b = outline[(i + 1) % n];
      const nx = -(a[1] - b[1]); const ny = a[0] - b[0]; const len = Math.hypot(nx, ny) || 1;
      const light = 0.34 + 0.3 * ((-nx * 0.5 + ny * 0.8) / len) * -1;
      faces.push([[at(a[0], a[1], 0.12), at(a[0], a[1], -0.12), at(b[0], b[1], -0.12), at(b[0], b[1], 0.12)], light * 0.8]);
      const k = 0.8;
      faces.push([[at(a[0], a[1], 0.12), at(b[0], b[1], 0.12), at(b[0] * k, b[1] * k, 0.2), at(a[0] * k, a[1] * k, 0.2)], light + 0.24]);
    }
    faces.map((f) => [...f, f[0].reduce((sum, p) => sum + p[2], 0)]).sort((p, q) => p[2] - q[2]).forEach(([pts, light]) => {
      if (facing(pts)) poly(ctx, pts, rgba(mix(pal.canvas, tone, Math.max(0.12, Math.min(0.95, light)))), rgba(tone, 0.25));
    });
    const inner = outline.map(([x, y]) => at(x * 0.8, y * 0.8, 0.2));
    const xs = inner.map((p) => p[0]);
    const fill = ctx.createLinearGradient(Math.min(...xs), stage.oy - stage.unit * 0.4, Math.max(...xs), stage.oy + stage.unit * 0.5);
    fill.addColorStop(0, rgba(mix(pal.canvas, tone, 0.34)));
    fill.addColorStop(1, rgba(mix(pal.canvas, tone, 0.1)));
    poly(ctx, inner, fill, rgba(tone, 0.9), 1.5);

    const ring = Array.from({ length: 28 }, (_, i) => at(Math.cos(i / 28 * 6.2832) * 0.115, 0.1 + Math.sin(i / 28 * 6.2832) * 0.115, 0.2));
    poly(ctx, ring, rgba(tone));
    poly(ctx, [at(-0.045, 0.05, 0.2), at(0.045, 0.05, 0.2), at(0.085, -0.22, 0.2), at(-0.085, -0.22, 0.2)], rgba(tone));
  }

  function drawShell(stage, ctx, pal, front) {
    const near = (z) => (front ? z >= 0 : z < 0);
    ctx.lineWidth = 1;
    links.forEach(([a, b]) => {
      const p = stage.project(...a); const q = stage.project(...b); const z = (p[2] + q[2]) / 2;
      if (!near(z)) return;
      ctx.strokeStyle = rgba(pal['border-strong'], front ? 0.12 + z * 0.3 : 0.12);
      ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
    });
    dust.forEach((d) => {
      const p = stage.project(...d);
      if (!near(p[2])) return;
      ctx.fillStyle = rgba(pal.secure, front ? 0.3 + p[2] * 0.5 : 0.18);
      const r = (front ? 1.5 : 1.1) * p[3];
      ctx.fillRect(p[0] - r / 2, p[1] - r / 2, r, r);
    });
    routes.forEach(([a, b], i) => {
      for (let k = 0; k < 28; k += 1) {
        const p = stage.project(...slerp(a, b, k / 28)); const q = stage.project(...slerp(a, b, (k + 1) / 28));
        if (!near(p[2])) continue;
        ctx.strokeStyle = rgba(pal.cyan, front ? 0.5 : 0.14); ctx.lineWidth = front ? 1.4 : 1;
        ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
      }
      const head = stage.project(...slerp(a, b, (stage.time * 0.22 + i * 0.37) % 1));
      if (near(head[2])) {
        ctx.fillStyle = rgba(pal.cyan, front ? 1 : 0.3);
        ctx.beginPath(); ctx.arc(head[0], head[1], front ? 3 : 2, 0, 7); ctx.fill();
      }
    });
  }

  function drawOrbits(stage, ctx, pal, front) {
    [[1.22, 0.42, 0.35], [1.34, -0.62, -0.26]].forEach(([radius, tilt, speed], index) => {
      const at = (a) => stage.project(Math.cos(a) * radius, Math.sin(a) * radius * Math.sin(tilt), Math.sin(a) * radius * Math.cos(tilt));
      for (let i = 0; i < 90; i += 1) {
        const p = at(i / 90 * 6.2832); const q = at((i + 1) / 90 * 6.2832);
        if ((p[2] >= 0) !== front) continue;
        ctx.strokeStyle = rgba(index ? pal.cyan : pal.secure, front ? 0.42 : 0.14); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
      }
      const s = at(stage.time * speed + index * 2);
      if ((s[2] >= 0) === front) {
        ctx.fillStyle = rgba(index ? pal.cyan : pal.secure, front ? 1 : 0.4);
        ctx.beginPath(); ctx.arc(s[0], s[1], 3.4 * s[3], 0, 7); ctx.fill();
      }
    });
  }

  function drawCases(stage, ctx, pal, front) {
    cases.forEach((c, i) => {
      const p = stage.project(...c.at);
      c.screen = p;
      if ((p[2] >= -0.05) !== front) return;
      const on = i === active; const tone = pal[c.tone];
      ctx.globalAlpha = front || on ? 1 : 0.35;
      ctx.fillStyle = rgba(tone, 0.18);
      ctx.beginPath(); ctx.arc(p[0], p[1], on ? 17 : 11 + (stage.animated ? Math.sin(stage.time * 2 + i) * 1.5 : 0), 0, 7); ctx.fill();
      ctx.fillStyle = rgba(tone);
      ctx.beginPath(); ctx.arc(p[0], p[1], on ? 6.5 : 5, 0, 7); ctx.fill();
      if (front || on) {
        ctx.font = '600 12px Outfit, system-ui, sans-serif';
        const text = `${c.no}  ${c.short}`;
        const width = ctx.measureText(text).width + 18;
        const x = p[0] > stage.w * 0.58 ? Math.min(p[0] + 14, stage.w - width - 2) : Math.max(p[0] - width - 14, 2);
        ctx.beginPath(); ctx.roundRect(x, p[1] - 13, width, 26, 8);
        ctx.fillStyle = rgba(pal['surface-1'], 0.94); ctx.fill();
        ctx.strokeStyle = rgba(tone, on ? 1 : 0.55); ctx.lineWidth = on ? 1.6 : 1; ctx.stroke();
        ctx.fillStyle = rgba(pal['text-1']); ctx.textBaseline = 'middle';
        ctx.fillText(text, x + 9, p[1] + 1);
        c.label = [x, p[1] - 13, width, 26];
      } else c.label = null;
      ctx.globalAlpha = 1;
    });
  }

  const hit = (x, y) => cases.findIndex((c) => c.screen && c.screen[2] >= -0.05
    && (Math.hypot(c.screen[0] - x, c.screen[1] - y) < 20
      || (c.label && x >= c.label[0] && x <= c.label[0] + c.label[2] && y >= c.label[1] && y <= c.label[1] + c.label[3])));

  const stage = new Stage(canvas, {
    yaw: 0.1,
    pitch: 0.22,
    pitchRange: [-0.7, 0.9],
    spin: 0.16,
    draw(self, ctx) {
      const pal = self.palette;
      self.unit = Math.min(self.w, self.h) * 0.335;
      self.ox = self.w / 2; self.oy = self.h / 2;
      drawOrbits(self, ctx, pal, false);
      drawShell(self, ctx, pal, false);
      drawCases(self, ctx, pal, false);
      drawShield(self, ctx, pal);
      drawShell(self, ctx, pal, true);
      drawOrbits(self, ctx, pal, true);
      drawCases(self, ctx, pal, true);
    },
    onHover(x, y) {
      const next = hit(x, y);
      if (next === active) return;
      setActive(next);
    },
    onTap(x, y) {
      const index = hit(x, y);
      if (index >= 0) anchors[index]?.click();
    }
  });

  function setActive(index) {
    active = index;
    canvas.style.cursor = index >= 0 ? 'pointer' : '';
    anchors.forEach((a, i) => a.classList.toggle('is-active', i === index));
    stage.wake();
  }

  // Pointing at a row in the list turns the sphere to that case study.
  anchors.forEach((anchor, i) => {
    const on = () => { setActive(i); stage.lookAt(-PLACES[i][1] + 0.55, 0.2, true); };
    const off = () => { stage.target = null; setActive(-1); };
    anchor.addEventListener('pointerenter', on);
    anchor.addEventListener('focus', on);
    anchor.addEventListener('pointerleave', off);
    anchor.addEventListener('blur', off);
  });
}
