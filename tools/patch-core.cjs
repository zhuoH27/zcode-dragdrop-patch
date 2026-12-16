#!/usr/bin/env node
/* eslint-disable */
// ============================================================================
// ZCode 拖拽建项目补丁 - 核心引擎（自动生成，请勿手改；生成器 make-patcher.cjs）
// 功能：把「拖文件夹到侧边栏自动添加为项目」补丁打进本机已安装的 ZCode。
// 平台：仅 Windows。版本：不锁版本号——任何 ZCode 版本都会尝试安装。
// v5 双轨适配：
//   Plan A legacy-v4 ：旧版精确锚点命中 → 使用逐字节验证过的 v4 注入载荷；
//   Plan B semantic  ：按语义锚点（OpenExternalFile / isValidLocalWorkspaceDirectory /
//                      handleOpenWorkspacePath / notifyRendererReady 等稳定字符串）
//                      自动发现当前构建的压缩标识符并现场生成注入代码（跨版本自适配）；
//   两轨都不匹配 → 安全拒绝（exit 2 / NOT-ADAPTED，不修改任何文件）。
//
// 用法（通常由 install.bat / uninstall.bat 调用）：
//   node patch-core.cjs install    打补丁（自动备份、失败自动回滚）
//   node patch-core.cjs uninstall  卸载补丁（恢复最近一次备份）
//   node patch-core.cjs status     查看状态
// 环境变量 ZCODE_ROOT 或参数 --root <dir> 可指定 ZCode 安装目录。
// 本脚本不包含任何 ZCode 程序代码；补丁由脚本在本机对已安装的 ZCode 生成。
// ============================================================================
// Electron 44 在 ELECTRON_RUN_AS_NODE（借 ZCode 运行时执行）下仍启用 asar fs 拦截：
// 路径以 .asar 结尾的裸 fs 算子会被按「asar 内部路径」解析——copyFileSync/readFileSync/
// openSync 抛 `ENOENT,  not found in <archive>`，statSync 静默返回 size 0。本引擎自管
// asar（用 @electron/asar 解析），必须显式关闭该层；纯 Node 环境下此属性无副作用。
process.noAsar = true;

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync, spawn } = require('child_process');

// ---- Plan A 载荷：从已验证构建（ZCode 4.1.2.11125）逐字节提取的注入内容 ----
// ---- （legacy-v4 精确锚点快速通道；Plan B 由 discoverSemantic 现场生成） ----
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

// ---------- v5 语义锚点发现（跨版本自动适配） ----------
// 稳定语义标记（字符串字面量与 keepNames 注解，不随压缩改名）：
//   main    X.handle(Y.OpenExternalFile,async(a,b)=>Z(b,W.logger,W.confirmExecutableFileOpen))
//           K(fn,"isValidLocalWorkspaceDirectory")  -> 目录校验函数（K 为 keepNames helper，名随构建变化）
//           K(fn,"handleOpenWorkspacePath")         -> 打开工作区函数
//   preload ,notifyRendererReady:h(()=>E.ipcRenderer.send(C.RendererReady),"notifyRendererReady")
const RE_MAIN = /(\w+)\.handle\((\w+)\.OpenExternalFile,async\((\w+),(\w+)\)=>(\w+)\(\4,(\w+)\.logger,\6\.confirmExecutableFileOpen\)\)/g;
const RE_PRELOAD = /,notifyRendererReady:(\w+)\(\(\)=>(\w+)\.ipcRenderer\.send\((\w+)\.RendererReady\),"notifyRendererReady"\)/g;
const RE_KEEP_VALIDATOR = /\w+\((\w+),"isValidLocalWorkspaceDirectory"\)/g;
const RE_KEEP_OPENFN = /\w+\((\w+),"handleOpenWorkspacePath"\)/g;
const RE_OPENFN_CALL = /(\w+)\(\w+,(?:\w+\.)?\w+,\{allowWithoutReadyWindow:!0/g;

function uniqueHit(re, text, label) {
  re.lastIndex = 0;
  const hits = [...text.matchAll(re)];
  if (hits.length !== 1) fail('语义标记 ' + label + ' 命中 ' + hits.length + ' 次（期望 1），中止', 2);
  return hits[0];
}

function discoverSemantic(main, preload) {
  if (!preload.includes('getPathForFile')) fail('preload 缺少 getPathForFile（该版本内部结构不同），中止', 2);
  const mh = uniqueHit(RE_MAIN, main, 'main.handle(OpenExternalFile)');
  const registry = mh[1], scopeObj = mh[6];

  // 打开工作区函数：keepNames 注解优先，调用点模式兜底
  let openFn = null;
  RE_KEEP_OPENFN.lastIndex = 0;
  const ko = [...main.matchAll(RE_KEEP_OPENFN)];
  if (ko.length === 1 && main.includes('function ' + ko[0][1] + '(')) {
    openFn = ko[0][1];
  } else {
    RE_OPENFN_CALL.lastIndex = 0;
    const names = [...new Set([...main.matchAll(RE_OPENFN_CALL)].map((h) => h[1]))];
    if (names.length !== 1) fail('无法唯一确定打开工作区函数（候选: ' + (names.join(',') || '无') + '），中止', 2);
    if (!main.includes('function ' + names[0] + '(')) fail('打开工作区函数定义缺失: ' + names[0] + '，中止', 2);
    openFn = names[0];
  }

  // 目录校验函数：keepNames 注解优先，打开函数体守卫调用兜底。
  // 兜底防错映射：只认有 function X( 声明的守卫候选；多个候选时优先选函数体
  // 含目录语义（.isDirectory()/.statSync(）的那个；仍不唯一则拒绝猜测（安全拒绝）。
  let validator = null;
  RE_KEEP_VALIDATOR.lastIndex = 0;
  const kv = [...main.matchAll(RE_KEEP_VALIDATOR)];
  if (kv.length === 1 && main.includes('function ' + kv[0][1] + '(')) {
    validator = kv[0][1];
  } else {
    const defIdx = main.indexOf('function ' + openFn + '(');
    const win = defIdx >= 0 ? main.slice(defIdx, defIdx + 600) : '';
    const cands = [...new Set([...win.matchAll(/if\(!(\w+)\(/g)].map((h) => h[1]))]
      .filter((n) => main.includes('function ' + n + '('));
    const fsLike = (n) => {
      // 只看候选自身函数体（到下一个 function 声明为止），避免窗口越界看进邻近函数
      const i = main.indexOf('function ' + n + '(');
      const j = main.indexOf('function ', i + 1);
      return /\.isDirectory\(\)|\.statSync\(|\.lstatSync\(/.test(main.slice(i, j < 0 ? i + 400 : j));
    };
    if (cands.length === 1) validator = cands[0];
    else if (cands.length > 1) {
      const fsCands = cands.filter(fsLike);
      if (fsCands.length === 1) validator = fsCands[0];
    }
    if (!validator) fail('无法唯一确定目录校验函数（守卫候选: ' + (cands.join(',') || '无') + '），拒绝猜测，中止', 2);
  }

  const ph = uniqueHit(RE_PRELOAD, preload, 'preload.notifyRendererReady');
  const helper = ph[1], electronObj = ph[2];

  // 生成注入代码：自有绑定统一用 __zdp 前缀，避免与压缩标识符同名遮蔽
  const mainInsert = ',' + registry + '.handle("zcode:open-workspace-from-drop",async(__zdpA,__zdpB)=>{if(typeof __zdpB!=="string"||!' + validator + '(__zdpB)){' + scopeObj + '.logger.warn("[drag-drop] 拖放目录无效，已忽略",{path:String(__zdpB).slice(0,300)});return{opened:!1}}' + scopeObj + '.logger.info("[drag-drop] 收到拖放打开工作区请求",{path:__zdpB});try{' + openFn + '(__zdpB,' + scopeObj + '.logger,{allowWithoutReadyWindow:!0})}catch(__zdpErr){' + scopeObj + '.logger.error("[drag-drop] 打开失败",{error:__zdpErr instanceof Error?__zdpErr.message:String(__zdpErr)})}return{opened:!0}})';
  const preloadInsert = ',openDroppedWorkspace:' + helper + '(__zdpP=>' + electronObj + '.ipcRenderer.invoke("zcode:open-workspace-from-drop",__zdpP),"openDroppedWorkspace")';

  // 生成代码语法自检（仅语法解析，不执行）
  try {
    new Function('return{' + preloadInsert.slice(1) + '}');
    new Function('return async()=>{' + mainInsert.slice(1) + '}');
  } catch (e) {
    fail('生成代码语法自检失败: ' + e.message, 2);
  }

  return { mainAnchor: mh[0], mainInsert, preloadAnchor: ph[0], preloadInsert };
}

function resolvePlan(main, preload) {
  // Plan A：legacy-v4 精确锚点（逐字节验证过的旧构建，命中即用原载荷）。
  // 锚点唯一性两轨对称检查（重复锚点会插错对象）；结构校验与 Plan B 一致（getPathForFile）。
  if (main.includes(MAIN_ANCHOR) && main.split(MAIN_ANCHOR).length === 2 &&
      preload.includes(PRELOAD_ANCHOR) && preload.split(PRELOAD_ANCHOR).length === 2 &&
      preload.includes('getPathForFile') &&
      main.includes('function Qp(') && main.includes('function rm(')) {
    return { plan: 'legacy-v4', mainAnchor: MAIN_ANCHOR, mainInsert: MAIN_INSERT, preloadAnchor: PRELOAD_ANCHOR, preloadInsert: PRELOAD_INSERT };
  }
  // Plan B：语义自动发现（标识符改名/结构微调可适配）
  try {
    const d = discoverSemantic(main, preload);
    d.plan = 'semantic';
    return d;
  } catch (e) {
    if (e && e.fatal && e.code === 2) {
      fail('两轨适配均未命中（legacy-v4 精确锚点 + 语义锚点对该版本内部结构都不兼容）。未做任何修改。诊断: ' + e.message, 2);
    }
    throw e;
  }
}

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
  const body = `$r = $env:ZP_ROOT; $sp = 0; if ($env:ZP_SELF) { $sp = [int]$env:ZP_SELF }; if (-not $r) { exit 0 }; Get-Process ZCode -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Id -ne $sp -and $_.Path.ToLower().StartsWith($r) } | ForEach-Object { $_.Id }`;
  try {
    const out = execFileSync('powershell', ['-NoProfile', '-Command', body], {
      encoding: 'utf8',
      env: Object.assign({}, process.env, { ZP_ROOT: path.resolve(root).toLowerCase(), ZP_SELF: String(process.pid) }),
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out.split(/\r?\n/).map(s => s.trim()).filter(Boolean).map(Number).filter(n => !isNaN(n));
  } catch (_) { return []; }
}
function stopZcode(root) {
  const pids = zcodePids(root);
  if (!pids.length) { log('  ZCode 未在运行'); return; }
  log('  正在关闭 ZCode（请先保存未保存的工作）...');
  // ZP_SELF 排除补丁进程自身：借 ZCode 运行时（ELECTRON_RUN_AS_NODE）执行时
  // 本进程也叫 ZCode.exe，不排除会在关闭阶段把自己一起杀掉，永远到不了替换步骤
  const body = `$r = $env:ZP_ROOT; $sp = 0; if ($env:ZP_SELF) { $sp = [int]$env:ZP_SELF }; Get-Process ZCode -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Id -ne $sp -and $_.Path.ToLower().StartsWith($r) } | Stop-Process -Force`;
  try {
    execFileSync('powershell', ['-NoProfile', '-Command', body], {
      encoding: 'utf8',
      env: Object.assign({}, process.env, { ZP_ROOT: path.resolve(root).toLowerCase(), ZP_SELF: String(process.pid) }),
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

// 还原 app.asar.unpacked 备份并消费之（rename 优先；失败退化复制并保留备份）。
// 消费语义：还原完成后备份消失，后续 uninstall 的"未安装"快速返回不会重复
// 还原旧备份、误伤 ZCode 更新带来的新 unpacked 内容。
function restoreUnpacked(resDir) {
  const baks = fs.readdirSync(resDir).filter(f => /^app\.asar\.unpacked\.bak_/.test(f)).sort();
  if (!baks.length) return false;
  const name = baks[baks.length - 1];
  const src = path.join(resDir, name);
  const cur = path.join(resDir, 'app.asar.unpacked');
  try {
    if (fs.existsSync(cur)) fs.rmSync(cur, { recursive: true, force: true });
    try {
      fs.renameSync(src, cur);
    } catch (_) {
      copyDir(src, cur); // rename 失败（如被占用）退化复制，保留备份
    }
    log('  已恢复 unpacked 目录（' + name + '）');
    return true;
  } catch (e) { log('  unpacked 恢复失败（一般不影响使用）: ' + e.message); return false; }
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
  // 大文件先复制到临时名，再原子替换目标，缩小"删了还没拷完"的损坏窗口
  const tmp = dst + '.zdpnew';
  for (let i = 0; i < 10; i++) {
    try {
      fs.copyFileSync(src, tmp);
      try {
        fs.renameSync(tmp, dst);
      } catch (_) {
        if (fs.existsSync(dst)) fs.unlinkSync(dst);
        fs.renameSync(tmp, dst);
      }
      return;
    } catch (e) {
      try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch (_) {}
      if (i === 9) throw e;
      try { execFileSync('powershell', ['-NoProfile', '-Command', 'Start-Sleep -Milliseconds 500'], { stdio: 'ignore' }); } catch (_) {}
    }
  }
}
function sleepMs(ms) {
  try { execFileSync('powershell', ['-NoProfile', '-Command', `Start-Sleep -Milliseconds ${ms}`], { stdio: 'ignore' }); } catch (_) {}
}

// ---------- 渲染包 IIFE 尾部处理（幂等；语义见 src/test-plan.cjs 的 T1-T4） ----------
// 防御：旧尾巴只允许出现在文件尾部区域。若标记出现在包中段（第三方补丁残留/
// 结构变化），按"截断其后全部内容"的老逻辑会静默删除大量代码——改为拒绝安装。
// 同时要求每个旧尾巴块形态完整（以 })(); 收尾）、块间仅空白，防止把尾巴后混入的
// 其它代码一并删掉。
const TAIL_REGION_MAX = 32 * 1024; // 单尾约 4KB；上限允许若干条积压旧尾巴
function applyTail(rb, tail) {
  let tIdx = rb.indexOf(TAIL_MARK);
  if (tIdx < 0) return rb.replace(/\s+$/, '') + '\n\n' + tail;
  if (rb.length - tIdx > TAIL_REGION_MAX) {
    fail('渲染包中发现拖放尾标记但不在文件尾部（其后 ' + (rb.length - tIdx) + ' 字节），疑似第三方补丁残留或结构变化；为避免误删代码中止', 2);
  }
  const parts = rb.slice(tIdx).split(TAIL_MARK);
  for (let i = 1; i < parts.length; i++) {
    if (!/\}\)\(\);?\s*$/.test(parts[i])) {
      fail('拖放尾标记后内容不是完整旧尾巴（混有其它代码），为避免误删代码中止', 2);
    }
  }
  while ((tIdx = rb.indexOf(TAIL_MARK)) >= 0) rb = rb.slice(0, tIdx).replace(/\s+$/, '') + '\n';
  return rb.replace(/\s+$/, '') + '\n\n' + tail;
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

  // ---- 注入点校验与适配规划（不动任何文件；不按版本号拦截） ----
  log('校验注入点匹配 ...');
  let main = asarLib.extractFile(asarPath, toAsar(MAIN_FILE)).toString('utf8');
  let preload = asarLib.extractFile(asarPath, toAsar(PRELOAD_FILE)).toString('utf8');
  const pl = resolvePlan(main, preload);
  const files = asarLib.listPackage(asarPath);
  const entryCount = files.length;
  const assets = files.map(normEntry).filter(f => f.startsWith('out/renderer/assets/') && f.endsWith('.js'));
  let rbPath = null, biggest = 0;
  for (const f of assets) {
    const s = asarLib.extractFile(asarPath, toAsar(f)).toString('utf8');
    if (s.includes('project-section') && s.length > biggest) { biggest = s.length; rbPath = f; }
  }
  if (!rbPath) fail('未找到侧边栏渲染 bundle（含 project-section，该版本内部结构不同），中止', 2);
  log('  注入点校验通过（适配: ' + pl.plan + '，条目 ' + entryCount + '，渲染 bundle: ' + rbPath + '）');

  // 备份/解包/重打包均为只读阶段，ZCode 可继续运行；仅替换前短暂关闭，缩短中断窗口
  const bak = backupAsar(root);

  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'zcode-dragdrop-'));
  const unpackDir = path.join(resDir, 'app.asar.unpacked');
  let stopped = false;
  let ub = null; // unpacked 交换时的备份路径（交换开始后失败须回滚还原）
  try {
    log('解包 app.asar（约 1-2 分钟）...');
    try {
      asarLib.extractAll(asarPath, work);
    } catch (e2) {
      fail('解包 app.asar 失败（若 app.asar.unpacked 与 app.asar 来自不同版本或更新未完成，请先修复/重装 ZCode 再重试）: ' + e2.message, 1);
    }
    if (fs.existsSync(unpackDir)) copyDir(unpackDir, work); // 原生模块放回树内再打包

    log('注入补丁代码 ...');
    // main
    const mi = main.indexOf(pl.mainAnchor);
    main = main.slice(0, mi + pl.mainAnchor.length) + pl.mainInsert + main.slice(mi + pl.mainAnchor.length);
    fs.writeFileSync(path.join(work, MAIN_FILE), main, 'utf8');
    // preload
    const pi = preload.indexOf(pl.preloadAnchor);
    preload = preload.slice(0, pi) + pl.preloadInsert + preload.slice(pi);
    fs.writeFileSync(path.join(work, PRELOAD_FILE), preload, 'utf8');
    // renderer：剥离旧 IIFE 尾巴（幂等，仅限尾部区域——见 applyTail 防御），追加 v4
    const rbFull = path.join(work, rbPath);
    const rb = applyTail(fs.readFileSync(rbFull, 'utf8'), IIFE_TAIL);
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

    // 构建与校验全部完成后才短暂关闭 ZCode，随后立即替换并重启
    if (!opts.noStart) { stopped = true; stopZcode(root); }
    log('替换 app.asar ...');
    replaceFile(outAsar, asarPath);
    if (!unpackedSame && fs.existsSync(builtUnpacked)) {
      ub = unpackDir + '.bak_' + new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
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
    if (ub) {
      // unpacked 交换可能只做了一半：还原到交换前状态（与 asar 回滚保持一致）
      try {
        if (fs.existsSync(unpackDir)) fs.rmSync(unpackDir, { recursive: true, force: true });
        if (fs.existsSync(ub)) { fs.renameSync(ub, unpackDir); log('  已还原 unpacked 目录'); }
      } catch (e2) { log('  unpacked 回滚失败！请手动将 ' + ub + ' 还原为 app.asar.unpacked'); }
    }
    if (stopped) { try { startZcode(root); } catch (_) {} }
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
  const st = await probe(asarLib, root);
  const patched = st.patchedMain || st.patchedBridge || st.patchedIife;
  // 安装中途失败/被杀可能残留 unpacked 备份（asar 已回滚但 unpacked 半新半旧），
  // "未安装"快速返回前必须一并清理，否则原生模块目录损坏无人修复
  const unBaks = fs.readdirSync(resDir).filter(f => /^app\.asar\.unpacked\.bak_/.test(f)).sort();
  if (st.probeOk && !patched && !unBaks.length) {
    log('补丁未安装（或已卸载过），无需操作');
    log('ZDP-RESULT: NOT-INSTALLED');
    return 0;
  }
  const bak = latestBackup(root);
  const needAsarRestore = patched || !st.probeOk;
  if (needAsarRestore && !bak) fail('未找到备份（app.asar.bak_*），无法卸载');
  let stopped = false;
  try {
    if (!opts.noStart) { stopped = true; stopZcode(root); }
    if (needAsarRestore) {
      log('恢复备份 ' + path.basename(bak) + ' ...');
      replaceFile(bak, path.join(resDir, 'app.asar'));
    }
    if (unBaks.length) restoreUnpacked(resDir);
    log(needAsarRestore ? '卸载完成。' : '残留备份已清理。');
    log('ZDP-RESULT: ' + (needAsarRestore ? 'UNINSTALLED' : 'NOT-INSTALLED'));
    if (!opts.noStart) startZcode(root);
    return 0;
  } catch (e) {
    log('失败：' + e.message);
    if (stopped) { try { startZcode(root); } catch (_) {} }
    throw e;
  }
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
async function cliMain() {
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
    if (e && e.stack) console.error(e.stack);
    console.log('ZDP-RESULT: ' + (e && e.code === 2 ? 'NOT-ADAPTED' : 'FAILED'));
    // e.code 可能是系统错误字符串（如 'ENOENT'），只接受数字作为退出码
    process.exit(typeof (e && e.code) === 'number' ? e.code : 1);
  }
}
if (require.main === module) cliMain();
module.exports = { resolvePlan, discoverSemantic, applyTail };
