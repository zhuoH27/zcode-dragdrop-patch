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
// 用法（通常由 install.bat / uninstall.bat 调用；agent 可直接调用本脚本）：
//   node patch-core.cjs install    打补丁（自动备份、失败自动回滚；幂等：已装则秒回 ALREADY-INSTALLED）
//   node patch-core.cjs uninstall  卸载补丁（恢复最近一次备份）
//   node patch-core.cjs status     查看状态（只读，可随时调用）
// 环境变量 ZCODE_ROOT 或参数 --root <dir> 可指定 ZCode 安装目录。
//   --no-start     完成后不自动启动 ZCode（替换前仍会短暂关闭运行中的 ZCode）
//   ZDP_NO_RELAY=1 跳过树外接力（install/uninstall 默认经 WMI 树外执行，防被级联结束）
// 机器可读契约：输出含一行 ZDP-RESULT: INSTALLED|ALREADY-INSTALLED|UNINSTALLED|NOT-INSTALLED|
//   NOT-ADAPTED|FAILED|UNKNOWN；退出码 0=成功 1=失败/未装 2=不适配（未改动任何文件）。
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
function zcodePids(root) {
  const body = `$r = $env:ZP_ROOT; $sp = 0; if ($env:ZP_SELF) { $sp = [int]$env:ZP_SELF }; $pp = 0; if ($env:ZP_PARENT) { $pp = [int]$env:ZP_PARENT }; if (-not $r) { exit 0 }; Get-Process ZCode -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Id -ne $sp -and $_.Id -ne $pp -and $_.Path.ToLower().StartsWith($r) } | ForEach-Object { $_.Id }`;
  try {
    const out = execFileSync('powershell', ['-NoProfile', '-Command', body], {
      encoding: 'utf8',
      env: Object.assign({}, process.env, { ZP_ROOT: path.resolve(root).toLowerCase(), ZP_SELF: String(process.pid), ZP_PARENT: process.env.ZP_PARENT || '' }),
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out.split(/\r?\n/).map(s => s.trim()).filter(Boolean).map(Number).filter(n => !isNaN(n));
  } catch (_) { return []; }
}
function stopZcode(root) {
  const pids = zcodePids(root);
  if (!pids.length) { log('  ZCode 未在运行'); return false; }
  log('  正在关闭 ZCode（请先保存未保存的工作）...');
  // ZP_SELF/ZP_PARENT 排除补丁进程自身与其接力父进程：借 ZCode 运行时（ELECTRON_RUN_AS_NODE）
  // 执行时本进程也叫 ZCode.exe，不排除会在关闭阶段把自己一起杀掉，永远到不了替换步骤
  const body = `$r = $env:ZP_ROOT; $sp = 0; if ($env:ZP_SELF) { $sp = [int]$env:ZP_SELF }; $pp = 0; if ($env:ZP_PARENT) { $pp = [int]$env:ZP_PARENT }; Get-Process ZCode -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Id -ne $sp -and $_.Id -ne $pp -and $_.Path.ToLower().StartsWith($r) } | Stop-Process -Force`;
  try {
    execFileSync('powershell', ['-NoProfile', '-Command', body], {
      encoding: 'utf8',
      env: Object.assign({}, process.env, { ZP_ROOT: path.resolve(root).toLowerCase(), ZP_SELF: String(process.pid), ZP_PARENT: process.env.ZP_PARENT || '' }),
      stdio: ['ignore', 'ignore', 'ignore'],
    });
  } catch (_) {}
  for (let i = 0; i < 15; i++) {
    if (!zcodePids(root).length) break;
    execFileSync('powershell', ['-NoProfile', '-Command', 'Start-Sleep -Seconds 1'], { stdio: 'ignore' });
  }
  if (zcodePids(root).length) fail('无法结束 ZCode 进程，请手动关闭后重试');
  log('  已关闭');
  return true;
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

// ---------- asar 快速重打包（内容流直写；任何异常由调用方回退完整路径） ----------
// 文件布局: [u32=4][u32 headerBufLen][headerBuf=[u32 payloadSize][u32 jsonLen][json][pad4]][内容流...]
// 实测内容流紧凑排列（相邻条目间 gap=0）；每个文件条目带 SHA256/4MB 分块 integrity。
// 策略：仅替换注入目标文件并重算其 integrity，其余条目字节级原样拷贝（含原始间隙），
// 未变更条目的 offset/size/integrity 除位移外一比一保留。
const INTEGRITY_BLOCK = 4194304;
function sha256Integrity(buf) {
  const hash = require('crypto').createHash('sha256').update(buf).digest('hex');
  const blocks = [];
  for (let o = 0; o < buf.length; o += INTEGRITY_BLOCK) {
    blocks.push(require('crypto').createHash('sha256').update(buf.subarray(o, o + INTEGRITY_BLOCK)).digest('hex'));
  }
  if (!blocks.length) blocks.push(hash);
  return { algorithm: 'SHA256', hash, blockSize: INTEGRITY_BLOCK, blocks };
}
function parseAsarHeader(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const sizeBuf = Buffer.alloc(8);
    if (fs.readSync(fd, sizeBuf, 0, 8, 0) !== 8) throw new Error('读取 asar 头长度失败');
    const hdrLen = sizeBuf.readUInt32LE(4);
    const hdrBuf = Buffer.alloc(hdrLen);
    if (fs.readSync(fd, hdrBuf, 0, hdrLen, 8) !== hdrLen) throw new Error('读取 asar 头失败');
    const jsonLen = hdrBuf.readUInt32LE(4);
    return { header: JSON.parse(hdrBuf.slice(8, 8 + jsonLen).toString('utf8')), contentStart: 8 + hdrLen };
  } finally { fs.closeSync(fd); }
}
// 收集文件条目（含路径）；packed 按内容流 offset 排序
function collectEntries(header) {
  const out = [];
  (function walk(node, base) {
    for (const name of Object.keys(node.files || {})) {
      const ent = node.files[name];
      const p = base ? base + '/' + name : name;
      if (ent.files) walk(ent, p);
      else out.push({ path: p, node: ent });
    }
  })(header, '');
  return out;
}
function buildPatchedAsarFast(origAsar, outAsar, subs) {
  const { header, contentStart } = parseAsarHeader(origAsar);
  const entries = collectEntries(header);
  const subPaths = new Set(Object.keys(subs));
  for (const p of subPaths) {
    const hit = entries.find((e) => e.path === p && !e.node.files);
    if (!hit) throw new Error('替换目标不在包内: ' + p);
    if (hit.node.unpacked || hit.node.link) throw new Error('替换目标是 unpacked/link 条目: ' + p);
  }
  const packed = entries.filter((e) => e.node.offset !== undefined && !e.node.unpacked).sort((a, b) => Number(a.node.offset) - Number(b.node.offset));
  // ---- 第一遍（纯计算）：推演新内容流布局 ----
  // 条目 offset 为内容流内相对偏移，与头部长度无关；间隙字节原样保留。
  // 注意：内容流在文件内的起点取决于新头部长度，必须先算完布局、序列化头部后再写内容。
  const layout = []; // {type:'gap', oldOff, size} | {type:'entry', oldOff, size, data?}
  let cursor = 0, oldCursor = 0;
  for (const e of packed) {
    const oldOff = Number(e.node.offset);
    const oldSize = e.node.size;
    if (oldOff > oldCursor) {
      layout.push({ type: 'gap', oldOff: oldCursor, size: oldOff - oldCursor });
      cursor += oldOff - oldCursor;
    }
    const sub = subs[e.path];
    if (sub) {
      e.node.offset = String(cursor);
      e.node.size = sub.length;
      if (e.node.integrity) e.node.integrity = sha256Integrity(sub);
      layout.push({ type: 'entry', oldOff, size: sub.length, data: sub });
      cursor += sub.length;
    } else {
      e.node.offset = String(cursor);
      layout.push({ type: 'entry', oldOff, size: oldSize });
      cursor += oldSize;
    }
    oldCursor = oldOff + oldSize;
  }
  const oldTotal = fs.statSync(origAsar).size - contentStart;
  if (oldTotal > oldCursor) {
    layout.push({ type: 'gap', oldOff: oldCursor, size: oldTotal - oldCursor });
    cursor += oldTotal - oldCursor;
  }
  // ---- 头部序列化（pickle 布局：[u32=4][u32 hdrLen][hdrBuf=[u32 payload][u32 jsonLen][json][pad4]]）----
  const json = JSON.stringify(header);
  const jsonLen = Buffer.byteLength(json, 'utf8');
  const pad = (4 - (jsonLen % 4)) % 4;
  const hdrBuf = Buffer.alloc(8 + jsonLen + pad);
  hdrBuf.writeUInt32LE(4 + jsonLen + pad, 0);
  hdrBuf.writeUInt32LE(jsonLen, 4);
  hdrBuf.write(json, 8, jsonLen, 'utf8');
  const sizeBuf = Buffer.alloc(8);
  sizeBuf.writeUInt32LE(4, 0);
  sizeBuf.writeUInt32LE(hdrBuf.length, 4);
  const newContentStart = 8 + hdrBuf.length;
  // ---- 第二遍（IO）：写头 + 按布局顺序写内容流 ----
  const fdIn = fs.openSync(origAsar, 'r');
  const fdOut = fs.openSync(outAsar, 'w');
  try {
    if (fs.writeSync(fdOut, sizeBuf, 0, 8, 0) !== 8) throw new Error('写入 asar 头长度失败');
    if (fs.writeSync(fdOut, hdrBuf, 0, hdrBuf.length, 8) !== hdrBuf.length) throw new Error('写入 asar 头失败');
    let wp = newContentStart;
    const buf = Buffer.alloc(1 << 20);
    for (const it of layout) {
      if (it.data) {
        if (fs.writeSync(fdOut, it.data, 0, it.data.length, wp) !== it.data.length) throw new Error('写入替换内容失败');
        wp += it.data.length;
      } else {
        let left = it.size, rp = it.oldOff;
        while (left > 0) {
          const n = Math.min(left, buf.length);
          if (fs.readSync(fdIn, buf, 0, n, contentStart + rp) !== n) throw new Error('读取原始字节失败');
          if (fs.writeSync(fdOut, buf, 0, n, wp) !== n) throw new Error('写入原始字节失败');
          rp += n; wp += n; left -= n;
        }
      }
    }
    fs.ftruncateSync(fdOut, wp);
  } finally {
    try { fs.closeSync(fdIn); } catch (_) {}
    try { fs.closeSync(fdOut); } catch (_) {}
  }
  return entries.length;
}

// 校验网：新旧包逐条目比对（路径集/大小/完整性/内容哈希）；仅允许 subs 中的条目内容变化。
// 独立性：结构解析走 @electron/asar 公共 API（listPackage），内容比对走本模块直读两包头部。
function verifyAgainstOriginal(asarLib, origAsar, outAsar, subs) {
  const lo = asarLib.listPackage(origAsar).map(normEntry).sort();
  const ln = asarLib.listPackage(outAsar).map(normEntry).sort();
  if (lo.length !== ln.length || lo.some((x, i) => x !== ln[i])) {
    throw new Error('校验失败：条目清单不一致（' + lo.length + ' vs ' + ln.length + '）');
  }
  const ho = parseAsarHeader(origAsar);
  const hn = parseAsarHeader(outAsar);
  const eo = new Map(collectEntries(ho.header).map((e) => [e.path, e.node]));
  const en = new Map(collectEntries(hn.header).map((e) => [e.path, e.node]));
  const hashOf = (file, contentStart, node) => {
    if (node.link) return 'link:' + node.link;
    if (node.unpacked) return 'unpacked:' + node.size;
    const fd = fs.openSync(file, 'r');
    try {
      const buf = Buffer.alloc(node.size);
      if (node.size > 0 && fs.readSync(fd, buf, 0, node.size, contentStart + Number(node.offset)) !== node.size) throw new Error('读取失败: ' + file);
      return require('crypto').createHash('sha256').update(buf).digest('hex');
    } finally { fs.closeSync(fd); }
  };
  for (const [p, no] of eo) {
    const nn = en.get(p);
    if (!nn) throw new Error('校验失败：新包缺失条目 ' + p);
    if (!!no.unpacked !== !!nn.unpacked || (no.link || '') !== (nn.link || '')) throw new Error('校验失败：条目类型变化 ' + p);
    if (subs[p]) {
      if (nn.size !== Buffer.byteLength(subs[p])) throw new Error('校验失败：替换条目大小不符 ' + p);
      const hSub = require('crypto').createHash('sha256').update(subs[p]).digest('hex');
      if (hashOf(outAsar, hn.contentStart, nn) !== hSub) throw new Error('校验失败：替换条目内容与预期不符 ' + p);
      if (nn.integrity && nn.integrity.hash !== hSub) throw new Error('校验失败：替换条目 integrity 不符 ' + p);
      continue;
    }
    if (no.size !== nn.size) throw new Error('校验失败：未变更条目大小变化 ' + p);
    if (JSON.stringify(no.integrity || null) !== JSON.stringify(nn.integrity || null)) throw new Error('校验失败：未变更条目 integrity 变化 ' + p);
    const hOld = hashOf(origAsar, ho.contentStart, no);
    const hNew = hashOf(outAsar, hn.contentStart, nn);
    if (hOld !== hNew) throw new Error('校验失败：未变更条目内容哈希不一致 ' + p);
  }
  return eo.size;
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

  // 备份/构建均为只读阶段，ZCode 可继续运行；仅替换前短暂关闭，缩短中断窗口
  const bak = backupAsar(root);

  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'zcode-dragdrop-'));
  // outAsar 放 work 之外：回退完整路径时 work 会被整树打包，不能混入半成品
  const outAsar = work + '-patched.asar';
  const unpackDir = path.join(resDir, 'app.asar.unpacked');
  let stopped = false;
  let ub = null; // unpacked 交换时的备份路径（交换开始后失败须回滚还原）
  try {
    log('注入补丁代码 ...');
    // main
    const mi = main.indexOf(pl.mainAnchor);
    main = main.slice(0, mi + pl.mainAnchor.length) + pl.mainInsert + main.slice(mi + pl.mainAnchor.length);
    // preload
    const pi = preload.indexOf(pl.preloadAnchor);
    preload = preload.slice(0, pi) + pl.preloadInsert + preload.slice(pi);
    // renderer：剥离旧 IIFE 尾巴（幂等，仅限尾部区域——见 applyTail 防御），追加 v4
    const rb = applyTail(asarLib.extractFile(asarPath, toAsar(rbPath)).toString('utf8'), IIFE_TAIL);
    new Function(IIFE_TAIL); // IIFE 语法自检
    const subs = {};
    subs[MAIN_FILE] = Buffer.from(main, 'utf8');
    subs[PRELOAD_FILE] = Buffer.from(preload, 'utf8');
    subs[rbPath] = Buffer.from(rb, 'utf8');

    let fast = false;
    try {
      log('快速重打包（未变更条目字节原样拷贝，约 1 分钟内）...');
      buildPatchedAsarFast(asarPath, outAsar, subs);
      verifyAgainstOriginal(asarLib, asarPath, outAsar, subs);
      fast = true;
    } catch (e2) {
      log('快速重打包未走通（' + e2.message + '），回退完整解包重打包 ...');
      try { fs.unlinkSync(outAsar); } catch (_) {}
    }

    let unpackedSame = false;
    if (!fast) {
      log('解包 app.asar（约 1-2 分钟）...');
      try {
        asarLib.extractAll(asarPath, work);
      } catch (e2) {
        fail('解包 app.asar 失败（若 app.asar.unpacked 与 app.asar 来自不同版本或更新未完成，请先修复/重装 ZCode 再重试）: ' + e2.message, 1);
      }
      if (fs.existsSync(unpackDir)) copyDir(unpackDir, work); // 原生模块放回树内再打包
      fs.writeFileSync(path.join(work, MAIN_FILE), main, 'utf8');
      fs.writeFileSync(path.join(work, PRELOAD_FILE), preload, 'utf8');
      fs.writeFileSync(path.join(work, rbPath), rb, 'utf8');
      log('重新打包（约 2-3 分钟）...');
      await asarLib.createPackageWithOptions(work, outAsar, { unpack: '*.{node,dll,exe}' });
      // unpacked 目录比对：一致则不动现有目录
      const builtUnpacked = outAsar + '.unpacked';
      if (fs.existsSync(unpackDir) && fs.existsSync(builtUnpacked)) {
        const a = walkFiles(builtUnpacked, builtUnpacked, []).sort();
        const b = walkFiles(unpackDir, unpackDir, []).sort();
        unpackedSame = a.length === b.length && a.every((x, i) => x === b[i]) &&
          a.every((rel) => fs.readFileSync(path.join(builtUnpacked, rel)).equals(fs.readFileSync(path.join(unpackDir, rel))));
      }
    } else {
      unpackedSame = true; // 快速路径不动 unpacked 目录
    }

    log('校验补丁包 ...');
    const n2 = asarLib.listPackage(outAsar).length;
    if (n2 !== entryCount) fail('打包条目数不一致（' + n2 + ' != ' + entryCount + '），中止');
    const m2 = asarLib.extractFile(outAsar, toAsar(MAIN_FILE)).toString('utf8');
    const p2 = asarLib.extractFile(outAsar, toAsar(PRELOAD_FILE)).toString('utf8');
    const r2 = asarLib.extractFile(outAsar, toAsar(rbPath)).toString('utf8');
    if (!m2.includes(MARK_MAIN) || !p2.includes(MARK_BRIDGE) || !r2.includes(MARK_IIFE)) fail('补丁标记缺失，中止');
    log('  校验通过（unpacked ' + (unpackedSame ? '一致，不替换' : '有差异，将替换并备份') + '）');

    // 构建与校验全部完成后才短暂关闭 ZCode，随后立即替换。
    // 注意：--no-start 不跳过此步（运行中的 app.asar 被占用无法替换），只控制完成后是否自动重启
    stopped = stopZcode(root);
    log('替换 app.asar ...');
    replaceFile(outAsar, asarPath);
    const builtUnpacked = outAsar + '.unpacked';
    if (!fast && !unpackedSame && fs.existsSync(builtUnpacked)) {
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
    if (stopped && !opts.noStart) { try { startZcode(root); } catch (_) {} }
    throw e;
  } finally {
    try { fs.rmSync(work, { recursive: true, force: true }); } catch (_) {}
    try { fs.rmSync(outAsar + '.unpacked', { recursive: true, force: true }); fs.rmSync(outAsar, { force: true }); } catch (_) {}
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
    // 恢复备份前须关闭 ZCode（运行中文件被占用）；--no-start 只控制完成后是否自动重启
    stopped = stopZcode(root);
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
    if (stopped && !opts.noStart) { try { startZcode(root); } catch (_) {} }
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

// ---------- 树外接力（安装/卸载默认经 WMI 脱离 ZCode 进程树执行） ----------
// 动机：install/uninstall 会短暂关闭 ZCode；若引擎进程在 ZCode 进程树/作业对象内
// （agent/终端常如此），关闭 ZCode 时会把引擎一并级联结束（日志停在"正在关闭 ZCode"）。
// 解法：经 WMI Win32_Process.Create 在树外重新拉起同款引擎干活（ZDP_RELAY_CHILD=1 防递归），
// 本进程只按行转播日志并转出退出码。ZP_PARENT 排除接力父进程，防止干活引擎把转播者杀掉。
// 失败降级：接力拉不起来就直接执行（与旧行为一致）。
function buildRelayWrap(exe, script, args, logF, exitF, markerF, electronEnv, parentPid) {
  const q = (s) => '"' + String(s).replace(/%/g, '%%') + '"';
  return [
    '@echo off',
    // 首行动作写 marker：启动成功以此为准（Invoke-CimMethod 返回值编组在部分环境会误报错）
    '> ' + q(markerF) + ' echo OK',
    'set "ZDP_RELAY_CHILD=1"',
    'set "ZP_PARENT=' + parseInt(parentPid, 10) + '"',
    electronEnv ? 'set "ELECTRON_RUN_AS_NODE=1"' : 'rem no electron env',
    q(exe) + ' ' + q(script) + ' ' + args.map(q).join(' ') + ' > ' + q(logF) + ' 2>&1',
    '> ' + q(exitF) + ' echo %errorlevel%',
    '',
  ].join('\r\n');
}
// 被创建进程的命令行：cmd.exe 托管批处理（WMI 创建的 powershell 在本机策略下秒死，cmd 可存活）。
// 双引号安全：整条启动器经 -EncodedCommand 下发，无任何 CreateProcess 转义层。
function buildRelayCl(wrapF) {
  return 'cmd /c ' + String.fromCharCode(34) + wrapF + String.fromCharCode(34);
}
// WMI 创建器脚本：经 -EncodedCommand 下发（UTF-16LE base64），引号免疫。
function buildRelayLaunch(cl) {
  const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
  return [
    '$ErrorActionPreference = \'Continue\'',
    '$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = ' + q(cl) + ' }',
    'if ($r.ReturnValue -ne 0) { Write-Output (\'RV=\' + $r.ReturnValue) }',
  ].join('\r\n') + '\r\n';
}
async function relayLaunch(args) {
  // 路径参数转绝对：WMI 子进程的工作目录是 System32，相对路径（--root 等）会失效
  const cwd = process.cwd();
  const fwdArgs = args.map((a, i) => (i > 0 && args[i - 1] === '--root' ? path.resolve(cwd, a) : a));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zdp-relay-'));
  const logF = path.join(tmp, 'relay.log');
  const exitF = path.join(tmp, 'relay.exit');
  const markerF = path.join(tmp, 'relay.marker');
  const wrapF = path.join(tmp, 'relay-wrap.bat');
  const wrapText = buildRelayWrap(process.execPath, process.argv[1], fwdArgs, logF, exitF, markerF, !!process.env.ELECTRON_RUN_AS_NODE, process.pid);
  // bat 无 BOM 时按 OEM 代码页读取：纯 ASCII 直写；含非 ASCII（如中文用户名路径）用 UTF-8 BOM
  // （Win10+ cmd 对带 BOM 的 UTF-8 批处理按 UTF-8 解析）
  if (/^[\x00-\x7f]*$/.test(wrapText)) fs.writeFileSync(wrapF, wrapText, 'ascii');
  else fs.writeFileSync(wrapF, String.fromCharCode(0xfeff) + wrapText, 'utf8');
  // WMI Win32_Process.Create：在 ZCode 进程树/作业对象之外创建进程（Start-Process 仍在树内，不够）。
  // 目标必须是 cmd.exe：WMI 拉起的 powershell 在部分环境会被策略/防护秒杀（实测创建后 100ms 内消失），
  // cmd.exe 存活正常。启动器经 -EncodedCommand 下发（UTF-16LE base64，无转义层），双引号安全。
  // 返回值对象在部分 PowerShell 环境编组失败（误报 CimType 错）但进程实际已创建，
  // 因此启动成败以壳脚本首行写出的 marker 文件为准。
  const cl = buildRelayCl(wrapF);
  const launchB64 = Buffer.from(buildRelayLaunch(cl), 'utf16le').toString('base64');
  let launchOut = '';
  try {
    launchOut = execFileSync('powershell', ['-NoProfile', '-EncodedCommand', launchB64], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) || '';
  } catch (_) {} // 返回值编组误报不作为失败依据，以 marker 为准
  const t0 = Date.now();
  while (!fs.existsSync(markerF)) {
    if (Date.now() - t0 > 10000) throw new Error('树外进程未启动（10 秒内未见启动标记）' + (launchOut ? '；启动器输出: ' + String(launchOut).trim().slice(0, 300) : ''));
    await new Promise((r) => setTimeout(r, 250));
  }
  log('  树外进程已拉起，转播输出中 ...');
  let shown = 0, carry = '';
  const deadline = Date.now() + 20 * 60 * 1000;
  for (;;) {
    try {
      const st = fs.statSync(logF);
      if (st.size > shown) {
        const buf = Buffer.alloc(st.size - shown);
        const fd = fs.openSync(logF, 'r');
        try { fs.readSync(fd, buf, 0, buf.length, shown); } finally { fs.closeSync(fd); }
        shown = st.size;
        let text = buf.toString('utf8');
        if (text.charCodeAt(0) === 0xfeff) text = text.slice(1); // 去 BOM（PS5 Out-File -Encoding utf8 会写）
        carry += text;
        const lines = carry.split('\n');
        carry = lines.pop();
        for (const l of lines) console.log(l.replace(/\r$/, ''));
      }
    } catch (_) {}
    if (fs.existsSync(exitF)) {
      if (carry) process.stdout.write(carry);
      const code = parseInt(fs.readFileSync(exitF, 'ascii').trim(), 10);
      try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
      return isNaN(code) ? 1 : code;
    }
    if (Date.now() > deadline) {
      fail('树外接力超时（20 分钟未结束）；现场日志保留在: ' + logF);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
}

// ---------- 入口 ----------
async function cliMain() {
  try {
    if (process.platform !== 'win32') fail('仅支持 Windows（当前平台: ' + process.platform + '）', 2);
    const cmd = process.argv[2] || 'status';
    const opts = { noStart: process.argv.includes('--no-start') };
    if ((cmd === 'install' || cmd === 'uninstall') && !process.env.ZDP_NO_RELAY && !process.env.ZDP_RELAY_CHILD) {
      try {
        log('树外接力执行（防关闭 ZCode 时被级联结束；ZDP_NO_RELAY=1 可跳过）...');
        process.exit(await relayLaunch(process.argv.slice(2)));
      } catch (e) {
        log('树外接力不可用（' + (e && e.message ? e.message : e) + '），改为直接执行');
      }
    }
    if (cmd === 'install') process.exit(await cmdInstall(opts));
    if (cmd === 'uninstall') process.exit(await cmdUninstall(opts));
    if (cmd === 'status') process.exit(await cmdStatus());
    log('用法: node patch-core.cjs {install|uninstall|status} [--root <ZCode目录>] [--no-start]');
    log('  --no-start       完成后不自动启动 ZCode（替换前仍会短暂关闭运行中的 ZCode）');
    log('  ZDP_NO_RELAY=1   跳过树外接力（确认不在 ZCode 进程树内执行时可用）');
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
module.exports = { resolvePlan, discoverSemantic, applyTail, sha256Integrity, parseAsarHeader, collectEntries, buildPatchedAsarFast, verifyAgainstOriginal, buildRelayWrap, buildRelayCl, buildRelayLaunch };
