#!/usr/bin/env node
/* eslint-disable */
// ============================================================================
// v5 双轨适配回归测试（纯 fixture，不接触本机 ZCode）。
// 用法: node src/test-plan.cjs   （全部通过输出 ALL-TESTS-PASSED，退出码 0）
// ============================================================================
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawnSync } = require('child_process');
const { resolvePlan, discoverSemantic, applyTail } = require(path.join(__dirname, '..', 'tools', 'patch-core.cjs'));

let passed = 0, failed = 0;
function t(name, fn) {
  try { fn(); console.log('  ok  ' + name); passed++; }
  catch (e) { console.log('  FAIL ' + name + ' -> ' + e.message); failed++; }
}
function throwsFatal(fn, code) {
  let caught = null;
  try { fn(); } catch (e) { caught = e; }
  if (!caught) throw new Error('expected throw, got none');
  if (!caught.fatal || caught.code !== code) throw new Error('expected fatal code ' + code + ', got ' + caught.code + ' (' + caught.message + ')');
}

// ---- fixture 1：legacy-v4 构建（精确锚点 + Qp/rm + keepNames） ----
const F1_MAIN = 'head;Re.handle(R.OpenExternalFile,async(n,s)=>Vf(s,e.logger,e.confirmExecutableFileOpen)),Re.on(R.RendererReady,n=>{});function Qp(e){return!0}function rm(e,t,r){}i(Qp,"isValidLocalWorkspaceDirectory");i(rm,"handleOpenWorkspacePath");tail';
const F1_PRELOAD = 'head,notifyRendererReady:s(()=>y.ipcRenderer.send(v.RendererReady),"notifyRendererReady"),getPathForFile:s(t=>t,"getPathForFile")';

// ---- fixture 2：标识符改名（Pe/P/gg/vm/Pm、b）+ keepNames ----
const F2_MAIN = 'head;Pe.handle(P.OpenExternalFile,async(n,s)=>gg(s,e.logger,e.confirmExecutableFileOpen)),Pe.on(P.RendererReady,n=>{});function vm(e){return!0}function Pm(e,t,r={}){if(!vm(e))return t.warn("x"),!1}i(vm,"isValidLocalWorkspaceDirectory");i(Pm,"handleOpenWorkspacePath");tail';
const F2_PRELOAD = 'head,notifyRendererReady:s(()=>y.ipcRenderer.send(b.RendererReady),"notifyRendererReady"),getPathForFile:s(t=>t,"getPathForFile")';

// ---- fixture 3：改名且无 keepNames（调用点 + 函数体守卫兜底发现） ----
const F3_MAIN = 'head;Zx.handle(Qy.OpenExternalFile,async(a,b)=>hh(b,ww.logger,ww.confirmExecutableFileOpen));function vv(e){return!0}function pp(e,t,r={}){if(!vv(e))return t.warn("x"),!1}pp(oo,tt,{allowWithoutReadyWindow:!0,x:1});tail';
const F3_PRELOAD = 'head,notifyRendererReady:k(()=>wx.ipcRenderer.send(ch.RendererReady),"notifyRendererReady"),getPathForFile:s(t=>t,"getPathForFile")';

// ---- fixture 4：完全不兼容 ----
const F4_MAIN = 'nothing relevant at all';
const F4_PRELOAD = 'nothing relevant at all';

console.log('v5 plan-resolver fixtures:');

t('F1 legacy-v4: 精确锚点命中 Plan A，载荷为逐字节 v4', () => {
  const pl = resolvePlan(F1_MAIN, F1_PRELOAD);
  if (pl.plan !== 'legacy-v4') throw new Error('plan=' + pl.plan);
  if (!pl.mainAnchor.startsWith('Re.handle(R.OpenExternalFile')) throw new Error('bad anchor');
  if (!pl.mainInsert.includes('!Qp(s)') || !pl.mainInsert.includes('rm(s,e.logger,{allowWithoutReadyWindow:!0})')) throw new Error('payload mismatch');
  if (!pl.preloadInsert.includes('openDroppedWorkspace:s(t=>y.ipcRenderer.invoke')) throw new Error('preload payload mismatch');
});

t('F2 semantic: 改名+keepNames 自动发现（Pe/vm/Pm/b）', () => {
  const pl = resolvePlan(F2_MAIN, F2_PRELOAD);
  if (pl.plan !== 'semantic') throw new Error('plan=' + pl.plan);
  if (!pl.mainAnchor.startsWith('Pe.handle(P.OpenExternalFile')) throw new Error('bad anchor: ' + pl.mainAnchor);
  if (!pl.mainInsert.includes('Pe.handle("zcode:open-workspace-from-drop"')) throw new Error('registry not used');
  if (!pl.mainInsert.includes('vm(__zdpB)')) throw new Error('validator not used');
  if (!pl.mainInsert.includes('Pm(__zdpB,e.logger,{allowWithoutReadyWindow:!0})')) throw new Error('openFn not used');
  if (!pl.preloadInsert.includes('s(__zdpP=>y.ipcRenderer.invoke')) throw new Error('preload helper/electronObj not used');
  if (pl.preloadAnchor.indexOf('b.RendererReady') < 0) throw new Error('preload anchor mismatch');
});

t('F3 semantic: 无 keepNames 时调用点+函数体守卫兜底（Zx/vv/pp/k/wx）', () => {
  const pl = resolvePlan(F3_MAIN, F3_PRELOAD);
  if (pl.plan !== 'semantic') throw new Error('plan=' + pl.plan);
  if (!pl.mainInsert.includes('vv(__zdpB)')) throw new Error('validator fallback failed');
  if (!pl.mainInsert.includes('pp(__zdpB,ww.logger,{allowWithoutReadyWindow:!0})')) throw new Error('openFn fallback failed');
  if (!pl.preloadInsert.includes('k(__zdpP=>wx.ipcRenderer.invoke')) throw new Error('preload fallback failed');
});

t('F4 不兼容结构：安全拒绝（fatal code 2）', () => {
  throwsFatal(() => resolvePlan(F4_MAIN, F4_PRELOAD), 2);
});

t('F5 锚点不唯一：安全拒绝', () => {
  const dup = F2_MAIN + F2_MAIN;
  throwsFatal(() => resolvePlan(dup, F2_PRELOAD), 2);
});

t('F6 缺 getPathForFile：安全拒绝', () => {
  throwsFatal(() => resolvePlan(F2_MAIN, 'notifyRendererReady:s(()=>y.ipcRenderer.send(b.RendererReady),"notifyRendererReady")'), 2);
});

t('F7 生成代码不含遮蔽风险绑定（自有绑定均为 __zdp 前缀）', () => {
  const pl = resolvePlan(F2_MAIN, F2_PRELOAD);
  const own = ['__zdpA', '__zdpB', '__zdpErr', '__zdpP'];
  for (const b of own) if (!pl.mainInsert.includes(b) && b !== '__zdpP') throw new Error('missing binding ' + b);
  if (!pl.preloadInsert.includes('__zdpP')) throw new Error('missing __zdpP');
});

// ==== 渲染包 IIFE 尾部手术（applyTail）：T1-T4 防御语义 ====
const T_TAIL = ';(function(){\nif(window.__zcodeSidebarDragDropV4)return;window.__zcodeSidebarDragDropV4=1})();\n';
const T_TAIL_V6 = ';(function(){\nif(window.__zcodeSidebarDragDropV6)return;window.__zcodeSidebarDragDropV6=2})();\n';
const T_BASE = 'bundle head code;\n';

t('T1 尾部追加幂等（重复安装不叠加尾巴）', () => {
  const a = applyTail(T_BASE, T_TAIL);
  const b = applyTail(a, T_TAIL);
  if (a !== b) throw new Error('not idempotent');
  if ((a.match(/\n;\(function\(\)\{\nif\(window\.__zcodeSidebarDragDrop/g) || []).length !== 1) throw new Error('tail duplicated');
});

t('T2 崩溃留下的双尾巴收敛为一', () => {
  const got = applyTail(T_BASE + T_TAIL + T_TAIL, T_TAIL);
  const want = applyTail(T_BASE, T_TAIL);
  if (got !== want) throw new Error('double tail not converged');
});

t('T3 未来版本同前缀尾巴可被替换', () => {
  const got = applyTail(T_BASE + T_TAIL_V6, T_TAIL);
  const want = applyTail(T_BASE, T_TAIL);
  if (got !== want) throw new Error('future tail not replaced');
  if (got.includes('V6')) throw new Error('old tail remained');
});

t('T4 尾标记出现在包中段：拒绝安装而非静默截断', () => {
  const rb = 'head;\n;(function(){\nif(window.__zcodeSidebarDragDropMid=1})();\n' + 'x=1;'.repeat(20000);
  throwsFatal(() => applyTail(rb, T_TAIL), 2);
});

t('T4b 尾巴后混有其它代码：拒绝安装（形态校验）', () => {
  throwsFatal(() => applyTail(T_BASE + T_TAIL + 'notATail();\n', T_TAIL), 2);
});

// ==== 兜底发现防错映射（P1-P5） ====
// P1：keepNames 注解命中但函数无 function 声明（箭头/变量定义）→ 安全拒绝，不得降级乱抓
const P1_MAIN = 'head;Pe.handle(P.OpenExternalFile,async(n,s)=>gg(s,e.logger,e.confirmExecutableFileOpen));var vm=e=>!0;var Pm=(e,t,r={})=>{if(!vm(e))return!1};i(vm,"isValidLocalWorkspaceDirectory");i(Pm,"handleOpenWorkspacePath");tail';

// P2：调用点兜底出现两个不同函数名 → 拒绝猜测
const P2_MAIN = 'head;Zx.handle(Qy.OpenExternalFile,async(a,b)=>hh(b,ww.logger,ww.confirmExecutableFileOpen));function vv(e){return!0}function pp(e,t,r={}){if(!vv(e))return!1}pp(oo,tt,{allowWithoutReadyWindow:!0});qq(oo,tt,{allowWithoutReadyWindow:!0});tail';

// P3：openFn 体内多个守卫候选且都有声明 → 选函数体含目录语义（.isDirectory()）的真校验器
const P3_MAIN = 'head;Zx.handle(Qy.OpenExternalFile,async(a,b)=>hh(b,ww.logger,ww.confirmExecutableFileOpen));function zz(e){return typeof e==="string"}function vv(e){try{return W.statSync(e).isDirectory()}catch{return!1}}function pp(e,t,r={}){if(!zz(e))return!1;if(!vv(e))return!1}pp(oo,tt,{allowWithoutReadyWindow:!0});tail';

// P3b：多个守卫候选都无法按语义区分 → 拒绝猜测（老逻辑会错抓首个 zz）
const P3B_MAIN = 'head;Zx.handle(Qy.OpenExternalFile,async(a,b)=>hh(b,ww.logger,ww.confirmExecutableFileOpen));function zz(e){return typeof e==="string"}function vv(e){return e.length>0}function pp(e,t,r={}){if(!zz(e))return!1;if(!vv(e))return!1}pp(oo,tt,{allowWithoutReadyWindow:!0});tail';

// P3c：无 function 声明的守卫候选（外层/箭头）被剔除，只剩唯一声明候选
const P3C_MAIN = 'head;Zx.handle(Qy.OpenExternalFile,async(a,b)=>hh(b,ww.logger,ww.confirmExecutableFileOpen));var zz=e=>typeof e==="string";function vv(e){return e.length>0}function pp(e,t,r={}){if(!zz(e))return!1;if(!vv(e))return!1}pp(oo,tt,{allowWithoutReadyWindow:!0});tail';

// P5：调用点第二实参为成员表达式（e.logger 形态）→ 放宽后仍可发现
const P5_MAIN = 'head;Zx.handle(Qy.OpenExternalFile,async(a,b)=>hh(b,ww.logger,ww.confirmExecutableFileOpen));function vv(e){return!0}function pp(e,t,r={}){if(!vv(e))return!1}pp(oo,tt.logger,{allowWithoutReadyWindow:!0});tail';

t('P1 keepNames 命中但无 function 声明：安全拒绝', () => {
  throwsFatal(() => resolvePlan(P1_MAIN, F2_PRELOAD), 2);
});

t('P2 调用点兜底多候选名：安全拒绝', () => {
  throwsFatal(() => resolvePlan(P2_MAIN, F2_PRELOAD), 2);
});

t('P3 多守卫候选按目录语义选中真校验器（vv 而非 zz）', () => {
  const pl = resolvePlan(P3_MAIN, F2_PRELOAD);
  if (!pl.mainInsert.includes('vv(__zdpB)')) throw new Error('validator should be vv');
  if (pl.mainInsert.includes('zz(__zdpB)')) throw new Error('mis-mapped to zz');
});

t('P3b 多守卫候选无法区分：拒绝猜测', () => {
  throwsFatal(() => resolvePlan(P3B_MAIN, F2_PRELOAD), 2);
});

t('P3c 无声明的守卫候选被剔除（zz 箭头定义不算）', () => {
  const pl = resolvePlan(P3C_MAIN, F2_PRELOAD);
  if (!pl.mainInsert.includes('vv(__zdpB)')) throw new Error('validator should be vv');
  if (pl.mainInsert.includes('zz(__zdpB)')) throw new Error('mis-mapped to zz');
});

t('P4 Plan A preload 锚点不唯一：拒绝（不得插到错误对象）', () => {
  throwsFatal(() => resolvePlan(F1_MAIN, F1_PRELOAD + F1_PRELOAD), 2);
});

t('P5 调用点第二实参为成员表达式仍可发现 openFn', () => {
  const pl = resolvePlan(P5_MAIN, F2_PRELOAD);
  if (!pl.mainInsert.includes('pp(__zdpB,ww.logger,{allowWithoutReadyWindow:!0})')) throw new Error('openFn call not synthesized');
});

// ==== 生成物防漂移：模板+载荷重新生成须与 tools/patch-core.cjs 逐字节一致 ====
t('生成物与模板重新生成恒等（防漂移）', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zdp-regen-'));
  try {
    const r = spawnSync(process.execPath, [path.join(__dirname, 'make-patcher.cjs'), tmp], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error('make-patcher failed: ' + (r.stderr || r.stdout || 'exit ' + r.status));
    const gen = fs.readFileSync(path.join(tmp, 'patch-core.cjs'), 'utf8');
    const cur = fs.readFileSync(path.join(__dirname, '..', 'tools', 'patch-core.cjs'), 'utf8');
    if (gen !== cur) throw new Error('regenerated patch-core.cjs differs from tools/patch-core.cjs');
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
  }
});

console.log(passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
console.log('ALL-TESTS-PASSED');
