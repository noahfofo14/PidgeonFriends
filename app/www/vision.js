// Ponte fra l'interfaccia e il riconoscimento, più il confronto fra piccioni.
// Soglie scelte su piccioni ripresi in scene mai viste dal modello (vedi README)
export const SURE = .78, MAYBE = .66;

let worker, n = 0;
const wait = new Map();
function ask(op, data = {}, transfer = []) {
  return new Promise((ok, no) => { const id = ++n; wait.set(id, [ok, no]); worker.postMessage({ id, op, ...data }, transfer); });
}

let starting;
/** Il worker riceve tutto dalla pagina e non chiede file: nelle WebView vecchie le sue richieste non passano dall'app. */
export function start() {
  return starting || (starting = (async () => {
    const buf = async u => { const r = await fetch(u); if (!r.ok) throw new Error('Manca ' + u); return r.arrayBuffer(); };
    const js = (code) => URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    const [ort, code, wasm, preciso, veloce, piume] = await Promise.all([buf('vendor/ort.wasm.bundle.min.mjs'), (await fetch('worker.js')).text(), buf('vendor/ort-wasm-simd-threaded.wasm'),
      buf('models/occhio.onnx'), buf('models/occhio-veloce.onnx'), buf('models/piume.onnx')]);
    await new Promise((ok, no) => {
      worker = new Worker(js(code.replaceAll('__ORT__', js(ort))), { type: 'module' });
      worker.onerror = e => { no(new Error(e.message || 'Il riconoscimento non parte')); for (const [, f] of wait.values()) f(new Error('Il riconoscimento si è fermato')); wait.clear(); };
      worker.onmessage = ({ data: m }) => { const w = wait.get(m.id); wait.delete(m.id); if (w) m.err ? w[1](new Error(m.err)) : w[0](m.ok); };
      ask('init', { wasm, models: { preciso, veloce, piume } }, [wasm, preciso, veloce, piume]).then(ok, no);
    });
  })());
}

export const live = (bmp, turn) => ask('live', { bmp, turn }, [bmp]);
export const find = bmp => ask('find', { bmp }, [bmp]);
export const printOf = (bmp, box) => ask('box', { bmp, box }, [bmp]);

const b64 = a => { let s = ''; const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); for (let i = 0; i < u.length; i += 4096) s += String.fromCharCode(...u.subarray(i, i + 4096)); return btoa(s); };
const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const pack = p => p && p.e ? { e: b64(Int16Array.from(p.e, v => Math.round(v * 32767))), c: b64(Uint8Array.from(p.c, v => Math.min(255, Math.round(v * 255)))) } : {};
export const unpack = t => t.e ? { e: Float32Array.from(new Int16Array(un64(t.e).buffer), v => v / 32767), c: Float32Array.from(un64(t.c), v => v / 255) } : null;

function dot(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
export const alike = (a, b) => .65 * dot(a.e, b.e) + .35 * dot(a.c, b.c);

/** Amici dal più somigliante: [{friend, score}]. refs: [{friend, p}] */
export function rank(p, refs) {
  const best = new Map();
  if (p && p.e) for (const r of refs) { const s = alike(p, r.p); if (s > (best.get(r.friend) ?? -1)) best.set(r.friend, s); }
  return [...best].map(([friend, score]) => ({ friend, score })).sort((a, b) => b.score - a.score);
}
/** 'sure' solo se è molto simile e stacca il secondo; altrimenti 'maybe' o 'no'. */
export function verdict(list) {
  if (!list.length || list[0].score < MAYBE) return 'no';
  return list[0].score >= SURE && (list.length < 2 || list[0].score - list[1].score > .025) ? 'sure' : 'maybe';
}
