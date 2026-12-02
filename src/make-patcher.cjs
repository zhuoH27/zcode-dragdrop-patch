// Generator: build a self-contained patch-core.cjs for distribution.
// It extracts the three EXACT injection payloads from the verified v4 build
// (full-extract) and splices them into patch-core.template.cjs as escaped
// string literals, so the generated patcher reproduces the verified build
// byte-for-byte. When full-extract is absent (it is not committed), the five
// Plan-A literals are re-read from the existing tools/patch-core.cjs instead,
// so template-only changes can be regenerated without the private extract.
const fs = require('fs');
const path = require('path');

const base = path.join(__dirname, 'full-extract');
const tplPath = path.join(__dirname, 'patch-core.template.cjs');
const outDir = process.argv[2] || path.join(__dirname, 'dist', 'ZCode-DragDrop-Patch-v4', 'tools');
const outPath = path.join(outDir, 'patch-core.cjs');
const genPath = path.join(__dirname, '..', 'tools', 'patch-core.cjs');

function payloadsFromFullExtract() {
  // ---- 1. extract MAIN insert + anchor ----
  const main = fs.readFileSync(path.join(base, 'out/main/index.js'), 'utf8');
  const MAIN_ANCHOR = 'Re.handle(R.OpenExternalFile,async(n,s)=>Vf(s,e.logger,e.confirmExecutableFileOpen))';
  if (main.split(MAIN_ANCHOR).length !== 2) throw new Error('MAIN_ANCHOR not unique in verified build');
  const mStart = main.indexOf(',Re.handle("zcode:open-workspace-from-drop"');
  const mEnd = main.indexOf(',Re.on(R.RendererReady');
  if (mStart < 0 || mEnd < 0 || mEnd <= mStart) throw new Error('MAIN insert bounds not found');
  const MAIN_INSERT = main.slice(mStart, mEnd); // includes leading comma, excludes ",Re.on(...)"
  console.log('MAIN_INSERT bytes:', MAIN_INSERT.length);

  // ---- 2. extract PRELOAD insert + anchor ----
  const preload = fs.readFileSync(path.join(base, 'out/preload/index.cjs'), 'utf8');
  const PRELOAD_ANCHOR = ',notifyRendererReady:s(()=>y.ipcRenderer.send(v.RendererReady),"notifyRendererReady")';
  if (preload.split(PRELOAD_ANCHOR).length !== 2) throw new Error('PRELOAD_ANCHOR not unique in verified build');
  const pStart = preload.indexOf(',openDroppedWorkspace:s(');
  const pEnd = preload.indexOf(PRELOAD_ANCHOR);
  if (pStart < 0 || pEnd < 0 || pEnd <= pStart) throw new Error('PRELOAD insert bounds not found');
  const PRELOAD_INSERT = preload.slice(pStart, pEnd);
  console.log('PRELOAD_INSERT bytes:', PRELOAD_INSERT.length);

  // ---- 3. extract renderer IIFE tail (appended at EOF by patch-v4) ----
  const renderer = fs.readFileSync(path.join(base, 'out/renderer/assets/styles-D2WmIVpU.js'), 'utf8');
  const tailMark = '\n;(function(){\nif(window.__zcodeSidebarDragDropV4)';
  const tIdx = renderer.lastIndexOf(tailMark);
  if (tIdx < 0) throw new Error('v4 IIFE tail not found in verified build');
  const IIFE_TAIL = renderer.slice(tIdx + 1); // from ';' to EOF (keeps trailing newline)
  console.log('IIFE_TAIL bytes:', IIFE_TAIL.length);
  if (!IIFE_TAIL.startsWith(';')) throw new Error('IIFE tail must start with ";"');
  if (!IIFE_TAIL.endsWith('})();\n')) throw new Error('IIFE tail does not end as expected');
  // reconstruct check: base stripped + '\n\n' + tail must equal current file
  const recon = renderer.slice(0, tIdx).replace(/\s+$/, '') + '\n\n' + IIFE_TAIL;
  if (recon !== renderer) throw new Error('renderer tail reconstruction mismatch (byte-identity would fail)');
  return { MAIN_ANCHOR, MAIN_INSERT, PRELOAD_ANCHOR, PRELOAD_INSERT, IIFE_TAIL };
}

function payloadsFromGenerated() {
  const src = fs.readFileSync(genPath, 'utf8');
  const out = {};
  for (const name of ['MAIN_ANCHOR', 'MAIN_INSERT', 'PRELOAD_ANCHOR', 'PRELOAD_INSERT', 'IIFE_TAIL']) {
    const prefix = 'const ' + name + ' = ';
    const line = src.split(/\r?\n/).find((l) => l.startsWith(prefix));
    if (!line) throw new Error('literal not found in generated file: ' + name);
    const lit = line.slice(prefix.length).replace(/;\s*$/, '');
    out[name] = JSON.parse(lit); // esc() output is valid JSON
    console.log(name, 'bytes (from generated):', out[name].length);
  }
  return out;
}

const hasExtract = fs.existsSync(path.join(base, 'out/main/index.js'));
console.log('payload source:', hasExtract ? 'src/full-extract' : 'tools/patch-core.cjs (fallback)');
const { MAIN_ANCHOR, MAIN_INSERT, PRELOAD_ANCHOR, PRELOAD_INSERT, IIFE_TAIL } =
  hasExtract ? payloadsFromFullExtract() : payloadsFromGenerated();

// ---- 4. escape as JS string literals (ASCII-only source) ----
function esc(s) {
  return JSON.stringify(s).replace(/[\u007f-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}

let tpl = fs.readFileSync(tplPath, 'utf8');
const reps = {
  __MAIN_ANCHOR__: esc(MAIN_ANCHOR),
  __MAIN_INSERT__: esc(MAIN_INSERT),
  __PRELOAD_ANCHOR__: esc(PRELOAD_ANCHOR),
  __PRELOAD_INSERT__: esc(PRELOAD_INSERT),
  __IIFE_TAIL__: esc(IIFE_TAIL),
};
for (const [k, v] of Object.entries(reps)) {
  if (!tpl.includes(k)) throw new Error('template placeholder missing: ' + k);
  tpl = tpl.split(k).join(v);
}
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outPath, tpl, 'utf8');
console.log('written:', outPath, tpl.length, 'bytes');

// ---- 5. sanity: generated file parses, payloads intact ----
const check = fs.readFileSync(outPath, 'utf8');
for (const [k, v] of Object.entries(reps)) {
  if (check.includes(k)) throw new Error('placeholder not replaced: ' + k);
}
new Function(check.replace(/^#![^\r\n]*\r?\n/, '')); // syntax parse (throws on error; shebang not valid in Function body)
console.log('GENERATE OK');
