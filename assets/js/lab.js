/* AEGIS NEXUS — Security Lab.

   Three working demonstrations of ideas the case studies rest on. Everything
   is computed in the visitor's browser and nothing is sent anywhere:

   randomness  RANDU against the browser's cryptographic generator, with real
               statistics on the sample being drawn
   network     flows checked against an allow-list on a generic zone model
   integrity   SHA-256 of an evidence note before and after an edit */

import { $, $$, el } from './core.js?v=32.0.0';
import { Stage, rgba, mix, box, poly, lerp } from './engine3d.js?v=32.0.0';

const TRIPLES = 3000;
const M = 2147483648;

/* ================= Randomness ================= */
function sample(kind) {
  const out = new Uint32Array(TRIPLES * 3);
  if (kind === 'randu') {
    let x = (crypto.getRandomValues(new Uint32Array(1))[0] % M) | 1;
    for (let i = 0; i < out.length; i += 1) { x = (65539 * x) % M; out[i] = x; }
  } else {
    crypto.getRandomValues(out);
    for (let i = 0; i < out.length; i += 1) out[i] >>>= 1;
  }
  return out;
}

function measure(values) {
  // Uses the top byte of each 31-bit value. RANDU's low bits are far worse, so
  // this is the comparison that is kindest to it.
  const counts = new Uint32Array(256);
  let ones = 0;
  values.forEach((v) => {
    const byte = v >>> 23;
    counts[byte] += 1;
    for (let b = byte; b; b &= b - 1) ones += 1;
  });
  let entropy = 0;
  counts.forEach((n) => { if (n) { const p = n / values.length; entropy -= p * Math.log2(p); } });
  let onPlane = 0;
  for (let i = 0; i < values.length; i += 3) {
    if ((9 * values[i] - 6 * values[i + 1] + values[i + 2]) % M === 0) onPlane += 1;
  }
  return { ones: ones / (values.length * 8), entropy, planes: onPlane / (values.length / 3) };
}

function initRandomness() {
  const canvas = $('#labRandom');
  if (!canvas) return;
  const buttons = $$('[data-source]');
  let points = [];
  let from = [];
  let blend = 1;
  let kind = 'randu';

  const stage = new Stage(canvas, {
    yaw: 0.7,
    pitch: 0.35,
    spin: 0.18,
    distance: 7,
    draw(self, ctx, dt) {
      const pal = self.palette;
      self.unit = Math.min(self.w, self.h) * 0.27;
      self.ox = self.w / 2;
      self.oy = self.h / 2;
      blend = self.animated ? Math.min(1, blend + dt * 1.6) : 1;
      const e = 1 - (1 - blend) ** 3;
      const corner = [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1], [-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]].map((p) => self.project(...p));
      ctx.lineWidth = 1;
      ctx.strokeStyle = rgba(pal['border-strong'], 0.6);
      [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]].forEach(([a, b]) => {
        ctx.beginPath();
        ctx.moveTo(corner[a][0], corner[a][1]);
        ctx.lineTo(corner[b][0], corner[b][1]);
        ctx.stroke();
      });
      const tone = kind === 'randu' ? pal.incident : pal.secure;
      for (let i = 0; i < points.length; i += 1) {
        const a = from[i] || points[i];
        const b = points[i];
        const p = self.project(lerp(a[0], b[0], e), lerp(a[1], b[1], e), lerp(a[2], b[2], e));
        const depth = (p[2] + 1.7) / 3.4;
        ctx.fillStyle = rgba(mix(pal['border-strong'], tone, 0.45 + depth * 0.55), 0.4 + depth * 0.6);
        const r = 1.3 + depth * 1.3;
        ctx.fillRect(p[0] - r / 2, p[1] - r / 2, r, r);
      }
    }
  });

  function run(next) {
    kind = next;
    const values = sample(kind);
    from = points;
    points = Array.from({ length: TRIPLES }, (_, i) => [0, 1, 2].map((k) => (values[i * 3 + k] / M) * 2 - 1));
    blend = from.length ? 0 : 1;
    const m = measure(values);
    $('#labOnes').textContent = `${(m.ones * 100).toFixed(1)}%`;
    $('#labEntropy').textContent = `${m.entropy.toFixed(2)} / 8`;
    $('#labPlanes').textContent = `${(m.planes * 100).toFixed(1)}%`;
    $('#labPlanes').dataset.state = m.planes > 0.5 ? 'fail' : 'pass';
    $('#labRandomVerdict').textContent = kind === 'randu'
      ? 'RANDU looks fine one number at a time. Plotted in threes, every point falls on one of 15 flat planes, so the next value is predictable.'
      : 'The browser’s cryptographic generator fills the cube with no visible structure, and essentially no points satisfy the plane equation.';
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.source === kind)));
    stage.wake();
  }

  buttons.forEach((b) => b.addEventListener('click', () => run(b.dataset.source)));
  // Edge-on to the planes 9x - 6y + z = k: the normal has no depth component.
  $('#labAlign')?.addEventListener('click', () => stage.lookAt(Math.atan2(1, 9), 0, true));
  $('#labSpin')?.addEventListener('click', () => stage.lookAt(0.7, 0.35));
  run('randu');
}

/* ================= Network zones ================= */
const ZONES = [
  { name: 'Physical process', y: -1.5 },
  { name: 'Controllers', y: -0.9 },
  { name: 'Supervisory', y: -0.3 },
  { name: 'Site operations', y: 0.3 },
  { name: 'DMZ', y: 0.9 },
  { name: 'Enterprise IT', y: 1.5 }
];
const ALLOWED = new Set(['5>4', '4>3', '3>2', '2>1', '1>0']);
const KNOWN = new Set(['business-client', 'relay', 'historian', 'operator-hmi', 'plc-1']);
const NORMAL = [
  { from: 5, to: 4, source: 'business-client' },
  { from: 4, to: 3, source: 'relay' },
  { from: 3, to: 2, source: 'historian' },
  { from: 2, to: 1, source: 'operator-hmi' },
  { from: 1, to: 0, source: 'plc-1' }
];
const ROGUE = 'unlisted-laptop';
const SCENARIOS = {
  normal: [],
  bypass: [{ from: 5, to: 1, source: 'business-client' }],
  rogue: [{ from: 2, to: 1, source: ROGUE }]
};

function inspect(flow) {
  if (!KNOWN.has(flow.source)) return 'not in the asset list';
  if (!ALLOWED.has(`${flow.from}>${flow.to}`)) return 'skips the zones between';
  return '';
}

function initNetwork() {
  const canvas = $('#labNetwork');
  if (!canvas) return;
  const buttons = $$('[data-scenario]');
  let flows = [];

  const spot = (zone, lane) => [-0.62 + lane * 0.62, ZONES[zone].y + 0.16, lane === 2 ? 0.28 : -0.12];

  const stage = new Stage(canvas, {
    yaw: 0.62,
    pitch: 0.42,
    pitchRange: [0.18, 0.95],
    distance: 9,
    draw(self, ctx) {
      const pal = self.palette;
      const wide = self.w > 480;
      self.unit = Math.min(self.w * 0.27, self.h * 0.215);
      self.ox = self.w * (wide ? 0.58 : 0.64);
      self.oy = self.h / 2;
      ZONES.forEach((zone, index) => {
        const corners = [[-1.05, -0.62], [1.05, -0.62], [1.05, 0.62], [-1.05, 0.62]].map(([x, z]) => self.project(x, zone.y, z));
        const hot = flows.some((f) => f.reason && (f.to === index || f.from === index));
        const tone = hot ? pal.incident : index === 4 ? pal.cyan : pal.secure;
        poly(ctx, corners, rgba(mix(pal['surface-1'], tone, 0.12), 0.82), rgba(tone, 0.6), 1.2);
        [0, 1, 2]
          .map((lane) => ({ lane, at: spot(index, lane) }))
          .map((o) => ({ ...o, depth: self.rotate(...o.at)[2] }))
          .sort((p, q) => p.depth - q.depth)
          .forEach(({ lane, at }) => {
            const rogue = index === 2 && lane === 2;
            if (rogue && !flows.some((f) => f.source === ROGUE)) return;
            const size = [[0.26, 0.2, 0.26], [0.34, 0.13, 0.26], [0.2, 0.26, 0.2]][(index + lane) % 3];
            box(self, ctx, [at[0], zone.y, at[2]], size, rogue ? pal.incident : mix(pal['border-strong'], tone, 0.55));
          });
        const left = corners.reduce((m, p) => (p[0] < m[0] ? p : m));
        ctx.font = `600 ${wide ? 13 : 11}px Outfit, system-ui, sans-serif`;
        ctx.textBaseline = 'middle';
        ctx.fillStyle = rgba(hot ? pal.incident : pal['text-1']);
        ctx.fillText(zone.name, 12, left[1]);
        const end = 18 + ctx.measureText(zone.name).width;
        if (left[0] - 6 > end) {
          ctx.strokeStyle = rgba(pal['border-strong'], 0.7);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(end, left[1]);
          ctx.lineTo(left[0] - 6, left[1]);
          ctx.stroke();
        }
      });
      flows.forEach((flow, i) => {
        const tone = flow.reason ? pal.incident : pal.secure;
        const a = spot(flow.from, flow.source === ROGUE ? 2 : flow.reason ? 0 : 1);
        const b = spot(flow.to, flow.reason ? 0 : 1);
        const bow = flow.reason ? 0.75 : 0;
        const at = (t) => self.project(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t) + Math.sin(Math.PI * t) * bow);
        ctx.strokeStyle = rgba(tone, flow.reason ? 0.95 : 0.6);
        ctx.lineWidth = flow.reason ? 2.2 : 1.5;
        ctx.setLineDash(flow.reason ? [6, 5] : []);
        ctx.beginPath();
        for (let k = 0; k <= 24; k += 1) {
          const p = at(k / 24);
          if (k) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        for (let k = 0; k < 2; k += 1) {
          const p = at(self.animated ? (self.time * 0.45 + i * 0.21 + k * 0.5) % 1 : 0.35 + k * 0.4);
          ctx.fillStyle = rgba(tone);
          ctx.beginPath();
          ctx.arc(p[0], p[1], flow.reason ? 5 : 3.6, 0, 7);
          ctx.fill();
        }
        if (flow.reason) {
          const p = at(1);
          const pulse = self.animated ? (self.time * 0.9) % 1 : 0.5;
          ctx.strokeStyle = rgba(tone, 1 - pulse);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(p[0], p[1], 8 + pulse * 22, 0, 7);
          ctx.stroke();
        }
      });
    }
  });

  function run(name) {
    flows = [...NORMAL, ...SCENARIOS[name]].map((flow) => ({ ...flow, reason: inspect(flow) }));
    const flagged = flows.filter((f) => f.reason);
    const rows = [...flagged, ...flows.filter((f) => !f.reason)].map((flow) => {
      const li = el('li');
      if (flow.reason) li.dataset.state = 'flagged';
      const text = el('span');
      text.append(
        el('strong', { text: `${ZONES[flow.from].name} to ${ZONES[flow.to].name}` }),
        el('small', { text: flow.reason ? `${flow.source}: ${flow.reason}` : flow.source })
      );
      li.append(text, el('em', { text: flow.reason ? 'Flagged' : 'Allowed' }));
      return li;
    });
    $('#labFlows').replaceChildren(...rows);
    $('#labNetworkVerdict').textContent = flagged.length
      ? `${flagged.length} of ${flows.length} flows flagged for a person to review. The monitor does not block it, because stopping traffic can disturb the process.`
      : `All ${flows.length} flows match the allow-list.`;
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.scenario === name)));
    stage.wake();
  }

  buttons.forEach((b) => b.addEventListener('click', () => run(b.dataset.scenario)));
  run('normal');
}

/* ================= Evidence integrity ================= */
const digest = async (text) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

function initIntegrity() {
  const canvas = $('#labHash');
  const original = $('#labOriginal');
  const copy = $('#labCopy');
  if (!canvas || !original || !copy) return;
  if (!crypto.subtle) {
    $('#labHashVerdict').textContent = 'Hashing needs a secure (HTTPS) page.';
    return;
  }
  const height = new Float32Array(256);
  let bits = new Uint8Array(256);
  let diff = new Uint8Array(256);
  let latest = 0;

  const stage = new Stage(canvas, {
    yaw: 0.72,
    pitch: 0.72,
    pitchRange: [0.3, 1.3],
    spin: 0.08,
    distance: 7,
    draw(self, ctx, dt) {
      const pal = self.palette;
      self.unit = Math.min(self.w * 0.34, self.h * 0.42);
      self.ox = self.w / 2;
      self.oy = self.h * 0.53;
      const cells = [];
      for (let i = 0; i < 256; i += 1) {
        const goal = diff[i] ? 0.34 : bits[i] ? 0.07 : 0.025;
        height[i] = self.animated ? lerp(height[i], goal, 1 - Math.exp(-7 * dt)) : goal;
        const x = ((i % 16) - 7.5) * 0.125;
        const z = (Math.floor(i / 16) - 7.5) * 0.125;
        cells.push([self.rotate(x, 0, z)[2], x, z, i]);
      }
      cells.sort((a, b) => a[0] - b[0]).forEach(([, x, z, i]) => {
        box(self, ctx, [x, 0, z], [0.105, height[i], 0.105], diff[i] ? pal.incident : bits[i] ? pal.secure : pal['border-strong']);
      });
    }
  });

  async function update() {
    latest += 1;
    const id = latest;
    const [a, b] = await Promise.all([digest(original.value), digest(copy.value)]);
    if (id !== latest) return;
    const next = new Uint8Array(256);
    const changed = new Uint8Array(256);
    let count = 0;
    for (let i = 0; i < 256; i += 1) {
      const shift = 7 - (i % 8);
      next[i] = (b[i >> 3] >> shift) & 1;
      changed[i] = ((a[i >> 3] >> shift) & 1) ^ next[i];
      count += changed[i];
    }
    bits = next;
    diff = changed;
    $('#labHashA').textContent = hex(a);
    $('#labHashB').textContent = hex(b);
    $('#labHashB').dataset.state = count ? 'fail' : 'pass';
    $('#labHashVerdict').textContent = count
      ? `No match: ${count} of 256 bits changed. The working copy is not the evidence that was recorded.`
      : 'Match: the working copy is identical to the recorded evidence.';
    stage.wake();
  }

  original.addEventListener('input', update);
  copy.addEventListener('input', update);
  $('#labTamper').addEventListener('click', () => {
    // Change the last digit, or add a full stop if there is none.
    const text = original.value;
    const at = text.search(/\d(?=\D*$)/);
    copy.value = at < 0 ? `${text}.` : `${text.slice(0, at)}${(Number(text[at]) + 1) % 10}${text.slice(at + 1)}`;
    update();
  });
  $('#labRestore').addEventListener('click', () => { copy.value = original.value; update(); });
  update();
}

/* ================= Tabs ================= */
export function initLab() {
  const tabs = $$('.lab-tab');
  if (!tabs.length) return;
  const select = (tab, focus = false) => {
    tabs.forEach((item) => {
      const on = item === tab;
      item.setAttribute('aria-selected', String(on));
      item.tabIndex = on ? 0 : -1;
      $(`#${item.getAttribute('aria-controls')}`).hidden = !on;
    });
    if (focus) tab.focus();
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('keydown', (event) => {
      const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      select(tabs[(next + tabs.length) % tabs.length], true);
    });
  });
  initRandomness();
  initNetwork();
  initIntegrity();
}
