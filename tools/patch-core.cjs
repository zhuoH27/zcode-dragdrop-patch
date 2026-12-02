#!/usr/bin/env node
/* eslint-disable */
// ============================================================================
// ZCode 拖拽建项目补丁 - 核心引擎（自动生成，请勿手改；生成器 make-patcher.cjs）
// 功能：把「拖文件夹到侧边栏自动添加为项目」补丁打进本机已安装的 ZCode。
// 平台：仅 Windows。版本：不锁版本号——任何 ZCode 版本都会尝试安装，
// 注入点与依赖符号匹配即装；该版本内部结构不同时安全拒绝（不修改任何文件）。
//
// 用法（通常由 install.bat / uninstall.bat 调用）：
//   node patch-core.cjs install    打补丁（自动备份、失败自动回滚）
//   node patch-core.cjs uninstall  卸载补丁（恢复最近一次备份）
//   node patch-core.cjs status     查看状态
// 环境变量 ZCODE_ROOT 或参数 --root <dir> 可指定 ZCode 安装目录。
// 本脚本不包含任何 ZCode 程序代码；补丁由脚本在本机对已安装的 ZCode 生成。
// ============================================================================
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync, spawn } = require('child_process');

// ---- 从已验证构建（来源 ZCode 4.1.2.11125）逐字节提取的注入内容 ----
const MAIN_ANCHOR = "Re.handle(R.OpenExternalFile,async(n,s)=>Vf(s,e.logger,e.confirmExecutableFileOpen))";
const MAIN_INSERT = ",Re.handle(\"zcode:open-workspace-from-drop\",async(n,s)=>{if(typeof s!==\"string\"||!Qp(s)){e.logger.warn(\"[drag-drop] \u62d6\u653e\u76ee\u5f55\u65e0\u6548\uff0c\u5df2\u5ffd\u7565\",{path:String(s).slice(0,300)});return{opened:!1}}e.logger.info(\"[drag-drop] \u6536\u5230\u62d6\u653e\u6253\u5f00\u5de5\u4f5c\u533a\u8bf7\u6c42\",{path:s});try{rm(s,e.logger,{allowWithoutReadyWindow:!0})}catch(t){e.logger.error(\"[drag-drop] \u6253\u5f00\u5931\u8d25\",{error:t instanceof Error?t.message:String(t)})}return{opened:!0}})";
const PRELOAD_ANCHOR = ",notifyRendererReady:s(()=>y.ipcRenderer.send(v.RendererReady),\"notifyRendererReady\")";
const PRELOAD_INSERT = ",openDroppedWorkspace:s(t=>y.ipcRenderer.invoke(\"zcode:open-workspace-from-drop\",t),\"openDroppedWorkspace\")";
const IIFE_TAIL = ";(function(){\nif(window.__zcodeSidebarDragDropV4)return;window.__zcodeSidebarDragDropV4=true;\ntry{document.documentElement.setAttribute('data-zcode-dragdrop-v4','1')}catch(_){}\nvar WIDE='aside[data-testid=\"sidebar\"],[id=\"sidebar\"],[data-workspace-sidebar-panel]';\nvar NARROW='section[data-testid=\"project-section\"],[data-purpose-section-list]';\nfunction zone(el){try{if(!el||!el.closest)return null;return el.closest(WIDE)||el.closest(NARROW)}catch(_){return null}}\nfunction isFileDrag(dt){try{if(!dt)return false;var t=dt.types;if(t){for(var i=0;i<t.length;i++){if(t[i]==='Files')return true}}var a=dt.items;if(a){for(var j=0;j<a.length;j++){if(a[j].kind==='file')return true}}return false}catch(_){return false}}\nfunction dirness(dt){try{var a=dt&&dt.items;if(a&&a.length){for(var i=0;i<a.length;i++){var it=a[i];if(it.kind!=='file')continue;var en=null;try{en=it.webkitGetAsEntry?it.webkitGetAsEntry():null}catch(_){}if(en&&typeof en.isDirectory==='boolean')return en.isDirectory;return null}}var f=dt&&dt.files&&dt.files[0];if(f){var e2=null;try{e2=f.webkitGetAsEntry?f.webkitGetAsEntry():null}catch(_){}if(e2&&typeof e2.isDirectory==='boolean')return e2.isDirectory}return null}catch(_){return null}}\nfunction pathOf(f){try{if(window.zcode&&window.zcode.getPathForFile){var p=window.zcode.getPathForFile(f);if(p)return p}}catch(_){}try{if(f&&typeof f.path==='string'&&f.path)return f.path}catch(_){}return null}\nfunction toast(msg){try{var t=document.getElementById('zcode-dragdrop-toast');if(!t){t=document.createElement('div');t.id='zcode-dragdrop-toast';(document.body||document.documentElement).appendChild(t)}t.textContent=msg;t.style.opacity='1';if(t._tm)clearTimeout(t._tm);t._tm=setTimeout(function(){t.style.opacity='0'},2600)}catch(_){}}\nvar hoverZ=null;\nfunction setHover(z){try{if(hoverZ&&hoverZ!==z){hoverZ.removeAttribute('data-zcode-drop-hover');hoverZ.removeAttribute('data-zcode-drop-hint')}z.setAttribute('data-zcode-drop-hover','1');z.setAttribute('data-zcode-drop-hint','\u91ca\u653e\u4ee5\u6dfb\u52a0\u9879\u76ee');hoverZ=z}catch(_){}}\nfunction clearHover(){try{if(hoverZ){hoverZ.removeAttribute('data-zcode-drop-hover');hoverZ.removeAttribute('data-zcode-drop-hint');hoverZ=null}}catch(_){}}\nfunction onOver(e){try{var z=zone(e.target);if(!z){clearHover();return}var dt=e.dataTransfer;if(!isFileDrag(dt)){clearHover();return}var d=dirness(dt);if(d===false){clearHover();return}e.preventDefault();e.stopImmediatePropagation();try{dt.dropEffect='copy'}catch(_){}setHover(z)}catch(_){}}\ndocument.addEventListener('dragenter',onOver,true);\ndocument.addEventListener('dragover',onOver,true);\ndocument.addEventListener('dragleave',function(e){try{if(hoverZ&&e.relatedTarget&&hoverZ.contains(e.relatedTarget))return;clearHover()}catch(_){}},true);\ndocument.addEventListener('drop',function(e){try{var z=zone(e.target);var dt=e.dataTransfer;var f=isFileDrag(dt)&&dt.files&&dt.files[0]?dt.files[0]:null;if(!z||!f){clearHover();return}e.preventDefault();e.stopImmediatePropagation();clearHover();var d=dirness(dt);if(d===false){toast('\u8bf7\u62d6\u5165\u6587\u4ef6\u5939');return}var p=pathOf(f);if(!p){toast('\u65e0\u6cd5\u8bfb\u53d6\u6587\u4ef6\u5939\u8def\u5f84');return}toast('\u6b63\u5728\u6253\u5f00: '+p);try{if(window.zcode&&window.zcode.openDroppedWorkspace){window.zcode.openDroppedWorkspace(p)}}catch(_){}}catch(_){}},true);\nwindow.addEventListener('dragend',function(){clearHover()},true);\nwindow.addEventListener('drop',function(){setTimeout(function(){clearHover()},0)},false);\ntry{var css=document.createElement('style');css.textContent='[data-zcode-drop-hover=\"1\"]{position:relative;outline:2px dashed rgba(90,160,255,.75);outline-offset:-2px;border-radius:10px}[data-zcode-drop-hover=\"1\"]::after{content:attr(data-zcode-drop-hint);position:absolute;left:50%;top:46px;transform:translateX(-50%);background:rgba(30,40,60,.95);color:#dce8ff;font-size:12px;padding:5px 12px;border-radius:8px;pointer-events:none;z-index:2147483000;white-space:nowrap;box-shadow:0 4px 16px rgba(0,0,0,.35)}#zcode-dragdrop-toast{position:fixed;left:50%;top:20px;transform:translateX(-50%);background:rgba(30,40,60,.95);color:#bfe0ff;font-size:12px;padding:6px 14px;border-radius:8px;pointer-events:none;opacity:0;transition:opacity .3s;z-index:2147483001;white-space:nowrap}';document.head&&document.head.appendChild(css)}catch(_){}\n})();\n";

const MARK_MAIN = 'zcode:open-workspace-from-drop';
const MARK_BRIDGE = 'openDroppedWorkspace';
const MARK_IIFE = '__zcodeSidebarDragDropV4';
const TAIL_MARK = '\n;(function(){\nif(window.__zcodeSidebarDragDrop';
// extractFile 只认无前导分隔的正斜杠路径；listPackage 在 Windows 返回 \ 开头的反斜杠名
const MAIN_FILE = 'out/main/index.js';
const PRELOAD_FILE = 'out/preload/index.cjs';
const normEntry = (f) => f.replace(/^[\\/]+/, '').split(/[\\/]/).join('/');
// extractFile 内部按 path.sep 切分路径（lib/asar.js），Windows 上须传反斜杠形式
const toAsar = (f) => f.split('/').join(path.sep);

function log(msg) { console.log(msg); }
function fail(msg, code) { const e = new Error(msg); e.fatal = true; e.code = code || 1; throw e; }

// ---------- asar 库（vendored 于 tools/node_modules）----------
let _asar = null;
async function getAsar() {
  if (_asar) return _asar;
  try {
    _asar = require('@electron/asar');
    if (_asar && _asar.createPackageWithOptions && _asar.extractAll) return _asar;
  } catch (_) {}
  _asar = await import('@electron/asar');
  if (_asar && _asar.createPackageWithOptions) return _asar;
  if (_asar && _asar.default && _asar.default.createPackageWithOptions) return _asar = _asar.default;
  fail('asar 库加载失败（tools/node_modules 缺失？）');
}

// ---------- 安装目录定位 ----------
function findZcodeRoot() {
  const cands = [];
  const argIdx = process.argv.indexOf('--root');
  if (argIdx >= 0 && process.argv[argIdx + 1]) cands.push(process.argv[argIdx + 1]);
  if (process.env.ZCODE_ROOT) cands.push(process.env.ZCODE_ROOT);
  const pf = process.env.ProgramFiles || 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'];
  const lap = process.env.LOCALAPPDATA;
  cands.push(path.join(pf, 'ZCode'));
  if (pf86) cands.push(path.join(pf86, 'ZCode'));
  if (lap) cands.push(path.join(lap, 'Programs', 'ZCode'));
  cands.push('D:\\Program Files\\ZCode', 'E:\\Program Files\\ZCode', 'C:\\Program Files\\ZCode');
  // 注册表（Inno Setup / NSIS 卸载项）
  for (const hive of ['HKLM', 'HKCU']) {
    try {
      const out = execFileSync('reg', ['query', hive + '\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall', '/s', '/f', 'ZCode'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      for (const line of out.split(/\r?\n/)) {
        const m = line.match(/InstallLocation\s+REG_SZ\s+(.+?)\s*$/i);
        if (m && m[1]) cands.push(m[1]);
      }
    } catch (_) {}
  }
  const seen = new Set();
  for (const c of cands) {
    const r = path.resolve(c);
    if (seen.has(r)) continue;
    seen.add(r);
    if (fs.existsSync(path.join(r, 'resources', 'app.asar'))) return r;
  }
  return null;
}

// ---------- ZCode 进程（只动目标安装目录下的） ----------
function psScript(body) {
  return execFileSync('powershell', ['-NoProfile', '-Command', body], {
    encoding: 'utf8',
    env: Object.assign({}, process.env, { ZP_ROOT: path.resolve(process.env.ZCODE_EXE_ROOT || '').toLowerCase() }),
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}
function zcodePids(root) {
  const body = `$r = $env:ZP_ROOT; if (-not $r) { exit 0 }; Get-Process ZCode -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.ToLower().StartsWith($r) } | ForEach-Object { $_.Id }`;
  try {
    const out = execFileSync('powershell', ['-NoProfile', '-Command', body], {
      encoding: 'utf8',
      env: Object.assign({}, process.env, { ZP_ROOT: path.resolve(root).toLowerCase() }),
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out.split(/\r?\n/).map(s => s.trim()).filter(Boolean).map(Number).filter(n => !isNaN(n));
  } catch (_) { return []; }
}
function stopZcode(root) {
  const pids = zcodePids(root);
  if (!pids.length) { log('  ZCode 未在运行'); return; }
  log('  正在关闭 ZCode（请先保存未保存的工作）...');
  const body = `$r = $env:ZP_ROOT; Get-Process ZCode -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.ToLower().StartsWith($r) } | Stop-Process -Force`;
  try {
    execFileSync('powershell', ['-NoProfile', '-Command', body], {
      encoding: 'utf8',
      env: Object.assign({}, process.env, { ZP_ROOT: path.resolve(root).toLowerCase() }),
      stdio: ['ignore', 'ignore', 'ignore'],
    });
  } catch (_) {}
  for (let i = 0; i < 15; i++) {
    if (!zcodePids(root).length) break;
    execFileSync('powershell', ['-NoProfile', '-Command', 'Start-Sleep -Seconds 1'], { stdio: 'ignore' });
  }
  if (zcodePids(root).length) fail('无法结束 ZCode 进程，请手动关闭后重试');
  log('  已关闭');
}
function startZcode(root) {
  const exe = path.join(root, 'ZCode.exe');
  if (!fs.existsSync(exe)) { log('  (未找到 ZCode.exe，跳过自动启动)'); return; }
  try {
    spawn(exe, [], { cwd: root, detached: true, stdio: 'ignore' }).unref();
    log('  已启动 ZCode');
  } catch (e) { log('  自动启动失败，请手动打开 ZCode：' + e.message); }
}

// ---------- 备份 ----------
function backupAsar(root) {
  const res = path.join(root, 'resources');
  const src = path.join(res, 'app.asar');
  const ts = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const dst = path.join(res, `app.asar.bak_${ts}`);
  if (fs.existsSync(dst)) fail('备份目标已存在：' + dst);
  fs.copyFileSync(src, dst);
  log('  已备份 app.asar -> ' + path.basename(dst));
  return dst;
}
function latestBackup(root) {
  const res = path.join(root, 'resources');
  const baks = fs.readdirSync(res).filter(f => /^app\.asar\.bak_\d{14}$/.test(f)).sort();
  return baks.length ? path.join(res, baks[baks.length - 1]) : null;
}

// ---------- 工具 ----------
function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name), d = path.join(dst, ent.name);
    if (ent.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}
function walkFiles(dir, base, out) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(p, base, out);
    else out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out;
}
function replaceFile(src, dst) {
  for (let i = 0; i < 10; i++) {
    try {
      if (fs.existsSync(dst)) fs.unlinkSync(dst);
      fs.copyFileSync(src, dst);
      return;
    } catch (e) {
      if (i === 9) throw e;
      try { execFileSync('powershell', ['-NoProfile', '-Command', 'Start-Sleep -Milliseconds 500'], { stdio: 'ignore' }); } catch (_) {}
    }
  }
}
function sleepMs(ms) {
  try { execFileSync('powershell', ['-NoProfile', '-Command', `Start-Sleep -Milliseconds ${ms}`], { stdio: 'ignore' }); } catch (_) {}
}

// ---------- 状态检测（不解包，只读 asar 内三段标记） ----------
async function probe(asarLib, root) {
  const asarPath = path.join(root, 'resources', 'app.asar');
  const r = { patchedMain: false, patchedBridge: false, patchedIife: false, probeOk: false };
  try {
    const main = asarLib.extractFile(asarPath, toAsar(MAIN_FILE)).toString('utf8');
    const preload = asarLib.extractFile(asarPath, toAsar(PRELOAD_FILE)).toString('utf8');
    r.patchedMain = main.includes(MARK_MAIN);
    r.patchedBridge = preload.includes(MARK_BRIDGE);
    // renderer bundle: try known name first, else scan assets listing
    const files = asarLib.listPackage(asarPath);
    const assets = files.map(normEntry).filter(f => f.startsWith('out/renderer/assets/') && f.endsWith('.js'));
    for (const f of assets) {
      try {
        const s = asarLib.extractFile(asarPath, toAsar(f)).toString('utf8');
        if (s.includes(MARK_IIFE)) { r.patchedIife = true; break; }
      } catch (_) {}
    }
    r.probeOk = true;
  } catch (e) {
    r.err = e.message;
  }
  return r;
}

// ---------- 打补丁主体 ----------
async function cmdInstall(opts) {
  const asarLib = await getAsar();
  const root = findZcodeRoot();
  if (!root) fail('未找到 ZCode 安装目录。可用 --root <目录> 或 ZCODE_ROOT 指定');
  log('目标安装目录: ' + root);
  const resDir = path.join(root, 'resources');
  const asarPath = path.join(resDir, 'app.asar');

  const st = await probe(asarLib, root);
  if (st.patchedMain && st.patchedBridge && st.patchedIife) {
    log('补丁已安装，无需重复。如需卸载: uninstall');
    log('ZDP-RESULT: ALREADY-INSTALLED');
    return 0;
  }
  if (st.patchedMain || st.patchedBridge || st.patchedIife) fail('检测到不完整的旧补丁，请先运行 uninstall 恢复原版，再重新 install');

  // ---- 注入点校验（不动任何文件；不按版本号拦截） ----
  log('校验注入点匹配 ...');
  let main = asarLib.extractFile(asarPath, toAsar(MAIN_FILE)).toString('utf8');
  let preload = asarLib.extractFile(asarPath, toAsar(PRELOAD_FILE)).toString('utf8');
  if (!main.includes(MAIN_ANCHOR)) fail('主进程注入点未找到（该版本内部结构与补丁不兼容）。未做任何修改。', 2);
  if (main.split(MAIN_ANCHOR).length !== 2) fail('主进程注入点不唯一，为安全起见中止', 2);
  for (const sym of ['function Qp(', 'function rm(']) if (!main.includes(sym)) fail('主进程缺少依赖符号 ' + sym + '（该版本内部结构不同），中止', 2);
  if (!preload.includes(PRELOAD_ANCHOR)) fail('preload 注入点未找到（该版本内部结构不同），中止', 2);
  if (!preload.includes('getPathForFile')) fail('preload 缺少 getPathForFile（该版本内部结构不同），中止', 2);
  const files = asarLib.listPackage(asarPath);
  const entryCount = files.length;
  const assets = files.map(normEntry).filter(f => f.startsWith('out/renderer/assets/') && f.endsWith('.js'));
  let rbPath = null, biggest = 0;
  for (const f of assets) {
    const s = asarLib.extractFile(asarPath, toAsar(f)).toString('utf8');
    if (s.includes('project-section') && s.length > biggest) { biggest = s.length; rbPath = f; }
  }
  if (!rbPath) fail('未找到侧边栏渲染 bundle（含 project-section，该版本内部结构不同），中止', 2);
  log('  注入点校验通过（条目 ' + entryCount + '，渲染 bundle: ' + rbPath + '）');

  if (!opts.noStart) stopZcode(root);
  const bak = backupAsar(root);

  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'zcode-dragdrop-'));
  try {
    log('解包 app.asar（约 1-2 分钟）...');
    asarLib.extractAll(asarPath, work);
    const unpackDir = path.join(resDir, 'app.asar.unpacked');
    if (fs.existsSync(unpackDir)) copyDir(unpackDir, work); // 原生模块放回树内再打包

    log('注入补丁代码 ...');
    // main
    const mi = main.indexOf(MAIN_ANCHOR);
    main = main.slice(0, mi + MAIN_ANCHOR.length) + MAIN_INSERT + main.slice(mi + MAIN_ANCHOR.length);
    fs.writeFileSync(path.join(work, MAIN_FILE), main, 'utf8');
    // preload
    const pi = preload.indexOf(PRELOAD_ANCHOR);
    preload = preload.slice(0, pi) + PRELOAD_INSERT + preload.slice(pi);
    fs.writeFileSync(path.join(work, PRELOAD_FILE), preload, 'utf8');
    // renderer：剥离旧 IIFE 尾巴（幂等），追加 v4
    const rbFull = path.join(work, rbPath);
    let rb = fs.readFileSync(rbFull, 'utf8');
    let tIdx;
    while ((tIdx = rb.indexOf(TAIL_MARK)) >= 0) rb = rb.slice(0, tIdx).replace(/\s+$/, '') + '\n';
    rb = rb.replace(/\s+$/, '') + '\n\n' + IIFE_TAIL;
    new Function(IIFE_TAIL); // IIFE 语法自检
    fs.writeFileSync(rbFull, rb, 'utf8');

    log('重新打包（约 2-3 分钟）...');
    const outAsar = path.join(work, 'app-patched.asar');
    await asarLib.createPackageWithOptions(work, outAsar, { unpack: '*.{node,dll,exe}' });

    log('校验补丁包 ...');
    const n2 = asarLib.listPackage(outAsar).length;
    if (n2 !== entryCount) fail('打包条目数不一致（' + n2 + ' != ' + entryCount + '），中止');
    const m2 = asarLib.extractFile(outAsar, toAsar(MAIN_FILE)).toString('utf8');
    const p2 = asarLib.extractFile(outAsar, toAsar(PRELOAD_FILE)).toString('utf8');
    const r2 = asarLib.extractFile(outAsar, toAsar(rbPath)).toString('utf8');
    if (!m2.includes(MARK_MAIN) || !p2.includes(MARK_BRIDGE) || !r2.includes(MARK_IIFE)) fail('补丁标记缺失，中止');
    // unpacked 目录比对：一致则不动现有目录
    const builtUnpacked = outAsar + '.unpacked';
    let unpackedSame = false;
    if (fs.existsSync(unpackDir) && fs.existsSync(builtUnpacked)) {
      const a = walkFiles(builtUnpacked, builtUnpacked, []).sort();
      const b = walkFiles(unpackDir, unpackDir, []).sort();
      unpackedSame = a.length === b.length && a.every((x, i) => x === b[i]) &&
        a.every((rel) => fs.readFileSync(path.join(builtUnpacked, rel)).equals(fs.readFileSync(path.join(unpackDir, rel))));
    }
    log('  校验通过（unpacked ' + (unpackedSame ? '一致，不替换' : '有差异，将替换并备份') + '）');

    log('替换 app.asar ...');
    replaceFile(outAsar, asarPath);
    if (!unpackedSame && fs.existsSync(builtUnpacked)) {
      const ub = unpackDir + '.bak_' + new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
      if (fs.existsSync(unpackDir)) { fs.renameSync(unpackDir, ub); log('  已备份 unpacked -> ' + path.basename(ub)); }
      copyDir(builtUnpacked, unpackDir);
    }
    log('安装完成。');
    log('ZDP-RESULT: INSTALLED');
    if (!opts.noStart) startZcode(root);
    log('测试：把一个文件夹拖到 ZCode 侧边栏，出现「释放以添加项目」后松手。');
    return 0;
  } catch (e) {
    log('失败：' + e.message);
    log('正在回滚 ...');
    try { replaceFile(bak, asarPath); log('  已恢复备份，未造成破坏'); } catch (e2) { log('  回滚失败！请手动将 ' + bak + ' 复制为 app.asar'); }
    throw e;
  } finally {
    try { fs.rmSync(work, { recursive: true, force: true }); } catch (_) {}
  }
}

async function cmdUninstall(opts) {
  const asarLib = await getAsar();
  const root = findZcodeRoot();
  if (!root) fail('未找到 ZCode 安装目录');
  log('目标安装目录: ' + root);
  const resDir = path.join(root, 'resources');
  const bak = latestBackup(root);
  if (!bak) fail('未找到备份（app.asar.bak_*），无法卸载');
  const st = await probe(asarLib, root);
  if (st.probeOk && !st.patchedMain && !st.patchedBridge && !st.patchedIife) {
    log('补丁未安装（或已卸载过），无需操作');
    log('ZDP-RESULT: NOT-INSTALLED');
    return 0;
  }
  if (!opts.noStart) stopZcode(root);
  log('恢复备份 ' + path.basename(bak) + ' ...');
  replaceFile(bak, path.join(resDir, 'app.asar'));
  const unpackedFlag = fs.readdirSync(resDir).filter(f => /^app\.asar\.unpacked\.bak_/.test(f)).sort();
  if (unpackedFlag.length) {
    const cur = path.join(resDir, 'app.asar.unpacked');
    try {
      if (fs.existsSync(cur)) fs.rmSync(cur, { recursive: true, force: true });
      copyDir(path.join(resDir, unpackedFlag[unpackedFlag.length - 1]), cur);
      log('  已恢复 unpacked 目录');
    } catch (e) { log('  unpacked 恢复失败（一般不影响使用）: ' + e.message); }
  }
  log('卸载完成。');
  log('ZDP-RESULT: UNINSTALLED');
  if (!opts.noStart) startZcode(root);
  return 0;
}

async function cmdStatus() {
  const asarLib = await getAsar();
  const root = findZcodeRoot();
  if (!root) { log('未找到 ZCode 安装目录'); return 1; }
  log('安装目录: ' + root);
  const st = await probe(asarLib, root);
  const patched = st.patchedMain && st.patchedBridge && st.patchedIife;
  log('补丁状态: ' + (st.probeOk ? (patched ? '已安装' : (st.patchedMain || st.patchedBridge || st.patchedIife ? '不完整' : '未安装')) : '检测失败: ' + st.err));
  const resDir = path.join(root, 'resources');
  const baks = fs.readdirSync(resDir).filter(f => /^app\.asar\.bak_/.test(f));
  log('备份: ' + (baks.length ? baks.length + ' 份（最近 ' + baks.sort().pop() + '）' : '无'));
  log('ZCode: ' + (zcodePids(root).length ? '运行中' : '未运行'));
  log('ZDP-RESULT: ' + (patched ? 'INSTALLED' : (st.probeOk ? 'NOT-INSTALLED' : 'UNKNOWN')));
  return patched ? 0 : 1;
}

// ---------- 入口 ----------
(async () => {
  try {
    if (process.platform !== 'win32') fail('仅支持 Windows（当前平台: ' + process.platform + '）', 2);
    const cmd = process.argv[2] || 'status';
    const opts = { noStart: process.argv.includes('--no-start') };
    if (cmd === 'install') process.exit(await cmdInstall(opts));
    if (cmd === 'uninstall') process.exit(await cmdUninstall(opts));
    if (cmd === 'status') process.exit(await cmdStatus());
    log('用法: node patch-core.cjs {install|uninstall|status} [--root <ZCode目录>] [--no-start]');
    process.exit(1);
  } catch (e) {
    if (!e.fatal) console.error('错误: ' + (e && e.message ? e.message : e));
    else console.error('中止: ' + e.message);
    console.log('ZDP-RESULT: ' + (e && e.code === 2 ? 'NOT-ADAPTED' : 'FAILED'));
    process.exit(e && e.code ? e.code : 1);
  }
})();
