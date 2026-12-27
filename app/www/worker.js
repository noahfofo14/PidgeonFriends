// Il riconoscimento gira qui, fuori dall'interfaccia. vision.js mette l'indirizzo giusto al posto del segnaposto.
import * as ort from "__ORT__";

const S = 416, E = 224;
// Classi COCO: 14 uccello, 15-23 altri animali. Un piccione visto da dietro o da vicino spesso sembra un altro animale.
const BIRD = 14, LAST_ANIMAL = 23;
const sess = {};

async function init({ wasm, models }) {
  ort.env.wasm.wasmBinary = wasm;
  ort.env.wasm.numThreads = 1;
  for (const [k, v] of Object.entries(models))
    sess[k] = await ort.InferenceSession.create(new Uint8Array(v), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
}

const canvases = {};
function ctx(size) {
  const c = canvases[size] || (canvases[size] = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true }));
  c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
  return c;
}

const area = b => b.w * b.h;
function iou(a, b) {
  const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)), h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return w * h / (area(a) + area(b) - w * h + 1e-9);
}

/** Un passaggio di YOLOX (BGR 0..255, bordo grigio). `scale` rimpicciolisce l'immagine: così vede anche i primi piani. */
async function pass(bmp, model, scale, flip, out) {
  const r = Math.min(S / bmp.width, S / bmp.height) * scale, W = bmp.width * r, H = bmp.height * r, ox = scale < 1 ? (S - W) / 2 : 0, oy = scale < 1 ? (S - H) / 2 : 0, c = ctx(S);
  c.save(); if (flip) { c.translate(S, 0); c.scale(-1, 1); }
  c.fillStyle = 'rgb(114,114,114)'; c.fillRect(0, 0, S, S); c.drawImage(bmp, ox, oy, W, H); c.restore();
  const d = c.getImageData(0, 0, S, S).data, n = S * S, x = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { x[i] = d[i * 4 + 2]; x[i + n] = d[i * 4 + 1]; x[i + 2 * n] = d[i * 4]; }
  const o = Object.values(await sess[model].run({ images: new ort.Tensor('float32', x, [1, 3, S, S]) }))[0].data;
  let k = 0;
  for (const st of [8, 16, 32]) for (let gy = 0; gy < S / st; gy++) for (let gx = 0; gx < S / st; gx++, k += 85) {
    if (o[k + 4] < .1) continue;
    let an = 0, any = 0; for (let j = 1; j < 80; j++) { const v = o[k + 5 + j]; if (v > any) any = v; if (j > BIRD && j <= LAST_ANIMAL && v > an) an = v; }
    const s = o[k + 4] * Math.max(o[k + 5 + BIRD], .8 * an), low = o[k + 4] * .6 * any; if (Math.max(s, low) < .15) continue;
    const w = Math.exp(o[k + 2]) * st, h = Math.exp(o[k + 3]) * st; let cx = (o[k] + gx) * st; const cy = (o[k + 1] + gy) * st; if (flip) cx = S - cx;
    const x0 = Math.max(0, cx - w / 2 - ox), y0 = Math.max(0, cy - h / 2 - oy), x1 = Math.min(W, cx + w / 2 - ox), y1 = Math.min(H, cy + h / 2 - oy);
    if (x1 - x0 > 6 && y1 - y0 > 6) out.push({ x: x0 / W, y: y0 / H, w: (x1 - x0) / W, h: (y1 - y0) / H, s, low });
  }
}
const inside = (a, b) => { const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)), h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)); return w * h / Math.min(area(a), area(b)); };
function best(found, key, thr) {
  const keep = [];
  for (const b of found.filter(b => b[key] >= thr).sort((a, b) => b[key] - a[key])) if (!keep.some(q => iou(q, b) > .5 || inside(q, b) > .88)) keep.push(b);
  return keep;
}
/** Piccioni nella foto, in coordinate 0..1. Se non c'è nessun animale, `wide` accetta anche altre sagome (mai le persone). */
async function detect(bmp, model, thr, wide) {
  const f = []; await pass(bmp, model, 1, false, f); await pass(bmp, model, .6, true, f);
  const b = best(f, 's', thr); return b.length || !wide ? b : best(f, 'low', .15).slice(0, 2);
}

const LIN = new Float32Array(256).map((_, i) => { const v = i / 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); });
const fl = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;

/** Istogramma dei colori del piumaggio in Lab, più peso al centro del riquadro. */
function colours(d) {
  const h = new Float32Array(11 * 9 * 9);
  for (let y = 0; y < E; y += 2) for (let x = 0; x < E; x += 2) {
    const i = (y * E + x) * 4, r = LIN[d[i]], g = LIN[d[i + 1]], b = LIN[d[i + 2]];
    const X = fl((.412453 * r + .35758 * g + .180423 * b) / .950456), Yv = .212671 * r + .71516 * g + .072169 * b, Y = fl(Yv), Z = fl((.019334 * r + .119193 * g + .950227 * b) / 1.088754);
    const q = (v, hi) => Math.min(Math.max(v, 0), hi);
    const L = q((116 * Y - 16) / 100 * 9.96, 9.99), A = q((500 * (X - Y) + 24) / 6, 7.99), B = q((200 * (Y - Z) + 28) / 8, 7.99);
    const li = L | 0, ai = A | 0, bi = B | 0, lf = L - li, af = A - ai, bf = B - bi;
    const w = Math.exp(-(((x - 111.5) / 70) ** 2 + ((y - 111.5) / 70) ** 2) / 2);
    for (let n = 0; n < 8; n++)
      h[((li + (n & 1)) * 9 + ai + (n >> 1 & 1)) * 9 + bi + (n >> 2)] += w * (n & 1 ? lf : 1 - lf) * (n & 2 ? af : 1 - af) * (n & 4 ? bf : 1 - bf);
  }
  let t = 0; for (const v of h) t += v;
  return h.map(v => Math.sqrt(v / t));
}

/** Impronta di un piccione: disegno delle penne (e) e colori (c). */
async function print(bmp, b, both) {
  const p = .04, w = b.w * bmp.width * (1 + 2 * p), h = b.h * bmp.height * (1 + 2 * p), x = b.x * bmp.width - w * p / (1 + 2 * p), y = b.y * bmp.height - h * p / (1 + 2 * p);
  const c = ctx(E), sum = new Float32Array(256); let col;
  const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(bmp.width, x + w), y1 = Math.min(bmp.height, y + h);
  for (const flip of both ? [0, 1] : [0]) {
    c.save(); if (flip) { c.translate(E, 0); c.scale(-1, 1); }
    c.drawImage(bmp, x0, y0, x1 - x0, y1 - y0, 0, 0, E, E); c.restore();
    const d = c.getImageData(0, 0, E, E).data, n = E * E, t = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { t[i] = d[i * 4] / 255; t[i + n] = d[i * 4 + 1] / 255; t[i + 2 * n] = d[i * 4 + 2] / 255; }
    if (!flip) col = colours(d);
    const e = (await sess.piume.run({ x: new ort.Tensor('float32', t, [1, 3, E, E]) })).e.data;
    for (let i = 0; i < 256; i++) sum[i] += e[i];
  }
  const l = Math.hypot(...sum);
  return { e: sum.map(v => v / l), c: col };
}

const ops = {
  init,
  /** Un'impronta sola per fotogramma, a turno fra i due piccioni più grandi: così il riquadro segue meglio. */
  async live({ bmp, turn }) {
    let boxes = (await detect(bmp, 'veloce', .2)).slice(0, 8);
    if (!boxes.length) { const f = []; await pass(bmp, 'preciso', turn % 2 ? 1 : .6, false, f); boxes = best(f, 's', .15).slice(0, 8); }
    const big = [...boxes].sort((a, c) => area(c) - area(a)).slice(0, 2), b = big[turn % (big.length || 1)];
    if (b) Object.assign(b, await print(bmp, b, false));
    return boxes;
  },
  async find({ bmp }) {
    return (await detect(bmp, 'preciso', .15, true)).filter(b => Math.min(b.w * bmp.width, b.h * bmp.height) > 40).slice(0, 8);
  },
  box: ({ bmp, box }) => print(bmp, box, true),
};

let turn = Promise.resolve();
onmessage = ({ data: m }) => {
  turn = turn.then(async () => {
    try { postMessage({ id: m.id, ok: await ops[m.op](m) }); }
    catch (e) { postMessage({ id: m.id, err: String(e && e.message || e) }); }
    finally { if (m.bmp) m.bmp.close(); }
  });
};
