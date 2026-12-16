# ZCode 拖拽建项目补丁（v5）

给 Windows 版 ZCode 增加一个功能：**把文件夹直接拖到侧边栏，松手即自动添加并打开项目**，不用像之前那样手动点好几下才能新建项目了。

- 拖「文件夹」到侧边栏任意位置：出现蓝色虚线框 +「释放以添加项目」提示，松手即建项目
- 拖「普通文件」到聊天输入框：仍是原来的附件行为
- 侧边栏内拖动排序等原有操作不受影响

注意：ZCode 更新后需要重新安装一次。v5 起常见的「标识符改名」类更新（甚至版本号相同、内部压缩产物不同的构建）可自动适配，详见下文「双轨适配」。

## 安装

**Agent / 一条命令（推荐）：**

```powershell
powershell -NoProfile -Command "irm https://raw.githubusercontent.com/zhuoH27/zcode-dragdrop-patch/main/install.ps1 | iex"
```

> AI Agent 请按 [AGENTS.md](AGENTS.md) 的契约判定结果：退出码 + `ZDP-RESULT:` 行（ASCII，任何控制台编码可靠）；完整状态表与无人值守用法见 [Agent 无人值守安装](#agent-无人值守安装)。

**人类 / 双击：** 下载本仓库（绿色按钮 Code → Download ZIP），解压后双击 `install.bat`。

> 安装会关闭并重启 ZCode，请先保存工作。改写 `Program Files` 需要管理员权限，脚本会自动请求提权。

**验证：** 拖一个文件夹到侧边栏，出现「释放以添加项目」后松手。

## 卸载

```powershell
powershell -NoProfile -Command "irm https://raw.githubusercontent.com/zhuoH27/zcode-dragdrop-patch/main/uninstall.ps1 | iex"
```

或双击 `uninstall.bat`。安装时会自动备份 `app.asar.bak_<时间戳>`，卸载即无损还原。

## Agent 无人值守安装

标准命令（Windows PowerShell / cmd，装完由引擎输出结果契约）：

```powershell
powershell -NoProfile -Command "irm https://raw.githubusercontent.com/zhuoH27/zcode-dragdrop-patch/main/install.ps1 | iex"
```

已克隆/解压本仓库时可直接跑引擎（免 Node：借 ZCode 自身运行时）：

```bat
set "ELECTRON_RUN_AS_NODE=1"
"C:\Program Files\ZCode\ZCode.exe" tools\patch-core.cjs install --no-start
```

或有 Node.js 时 `node tools\patch-core.cjs install --no-start`（卸载换 `uninstall`，查询状态用 `status`）。

**结果契约**（统一输出一行 `ZDP-RESULT:` + 退出码）：

| 输出行 | 退出码 | 含义 |
| --- | --- | --- |
| `ZDP-RESULT: INSTALLED` | 0 | 安装完成（默认已自动重启 ZCode，`--no-start` 则不重启） |
| `ZDP-RESULT: ALREADY-INSTALLED` | 0 | 已安装，幂等秒回，未改任何文件 |
| `ZDP-RESULT: UNINSTALLED` | 0 | 卸载完成，已还原安装前备份 |
| `ZDP-RESULT: NOT-INSTALLED` | 1 | 本就未安装，无需卸载（预期返回，非故障） |
| `ZDP-RESULT: NOT-ADAPTED` | 2 | 当前 ZCode 版本结构不支持，安全拒绝，未改任何文件 |
| `ZDP-RESULT: ELEVATED-RETRY` | 3 | 仅 install.ps1：已请求提权，终态在提权窗口报告（Agent 请改用管理员终端重跑） |
| `ZDP-RESULT: FAILED` | 1 | 失败（上方有详情），已自动回滚 |

**Agent 注意事项：**

- 无人值守加 `--no-start`（完成后不自动重启；替换前仍会短暂关闭运行中的 ZCode）；
  经 bat 入口时设 `ZDP_NOPAUSE=1` 跳过结尾暂停。
- install/uninstall 默认经**树外接力**执行：用 WMI 在 ZCode 进程树外拉起干活引擎，
  收尾关闭 ZCode 不会级联杀掉安装进程；`ZDP_NO_RELAY=1` 可跳过（确认不在 ZCode 进程树内时），
  接力拉不起会自动降级直接执行并如实提示。
- Git Bash 里传 Windows 路径务必加引号（裸反斜杠会被 shell 吃掉）：
  `node tools/patch-core.cjs install --root "D:\Program Files\ZCode"`。
- 幂等：重复安装返回 `ALREADY-INSTALLED`；重复卸载返回 `NOT-INSTALLED`（退出码 1，属预期）。

## 它如何工作

对本机已安装的 ZCode 现场打补丁，共三处注入（约 4KB）：

1. 主进程：增加一个「打开工作区」接口（复用 ZCode 自身的项目打开链路）
2. 预加载脚本：增加一个桥接函数
3. 界面脚本：增加一段拖放处理（判目录、高亮提示、调用桥接）

安装前自动备份、每步校验、任何失败自动回滚。本仓库不含任何 ZCode 程序代码，
补丁由脚本在你的电脑上对已安装的 ZCode 生成。

### 双轨适配（v5）

安装引擎按两级策略定位注入点：

- **Plan A 旧版精确锚点**：与 v4 验证构建逐字节一致的旧版 → 使用当年逐字节验证过的注入载荷（旧版兼容性有保证）
- **Plan B 语义锚点**：按不随压缩改名的语义标记（`OpenExternalFile`、`isValidLocalWorkspaceDirectory`、
  `handleOpenWorkspacePath`、`notifyRendererReady` 等字符串字面量 / keepNames 注解）自动发现当前构建
  的压缩标识符，现场生成注入代码——常见的改名类更新无需等补丁更新
- **两轨都不匹配**（结构性变化）→ 安全拒绝（`NOT-ADAPTED`，不修改任何文件），需等补丁更新

安装为**短中断窗口**：备份/解包/重打包都在 ZCode 运行时完成，仅替换前关闭几秒并自动重启。

### 版本记录

- **v5.2**（2026-12-16）：面向 Agent 自动安装的稳定性/速度/便利性加固。① **树外接力**：
  install/uninstall 默认经 WMI `Win32_Process.Create` 在 ZCode 进程树外拉起引擎干活（本进程只
  转播输出/转出退出码，`ZP_PARENT` 保护转播者），收尾关闭 ZCode 不再级联杀掉安装进程；实测定位
  根因——WMI 拉起的 powershell 在本机策略下创建后 100ms 内被杀（cmd.exe 正常）→ 接力壳改为
  **cmd 批处理托管**，WMI 创建器经 `-EncodedCommand` 下发（整条链路零转义层、不依赖 powershell）。
  ② `--no-start` 语义修正：只抑制完成后自动重启，不再跳过收尾关闭（运行中的 app.asar 被锁，
  必须先关）。③ **快速重打包**：389MB 包不再全量解包/重打包——内容流原样拷贝、仅替换 3 个文件并
  重算校验和，安装约 18 秒（原 4–5 分钟）；配独立校验网（条目集合 + 逐条 SHA256 与原包比对），
  校验不过自动回退旧路径。④ 幂等快路径（`ALREADY-INSTALLED` 秒回）与结果契约扩展
  （`UNINSTALLED`/`NOT-INSTALLED`/`ELEVATED-RETRY`）；install.bat/uninstall.bat 支持
  `ZDP_NOPAUSE=1` 免暂停；install.ps1 提权分支补 `ZDP-RESULT: ELEVATED-RETRY` + 退出码 3
  （原裸 `exit 0` 断约）。验证：26 项回归全绿；假 root 端到端经树外接力 install→
  ALREADY-INSTALLED→uninstall（卸载后 SHA256 与原包逐字节一致）→install→status 全通过。
- **v5.1**（2026-12-16）：依据测试者反馈修复两个 bug。① 双击 install.bat/uninstall.bat 闪退：
  失败提示 `echo (code %RC%)` 的括号未转义，cmd 在解析 `if (...)` 块时提前闭合报「此时不应有 .。」
  （成功路径同样中招）→ 转义为 `^(code %RC%^)`，并统一 bat 为 CRLF 入库（`.gitattributes` 固化）。
  ② 安装在语义适配通过后报 `ENOENT … not found in app.asar`：Electron 44 借 ZCode 运行时执行时仍
  启用 asar fs 拦截，裸 fs 算子被按「asar 内部路径」解析 → 引擎顶部 `process.noAsar = true` 显式关闭
  （纯 Node 环境无副作用）；另修退出码类型（`e.code` 可能是 `'ENOENT'` 字符串，只接受数字）、
  失败时打印完整堆栈、解包失败补充修复指引。验证：假 root 端到端（Electron 运行时）安装/状态/
  卸载往返通过，卸载后 SHA256 与原包逐字节一致；20 项回归全绿；对 2026-12-14 新构建只读探测
  语义适配可命中（`PLAN: semantic`）。
- **v5**（2026-12-02）：双轨适配（语义锚点自动发现 + 旧版精确锚点保真回退）；安装顺序重排为短中断
  窗口；`replaceFile` 原子替换；`make-patcher.cjs` 支持无 full-extract 时从现有生成物回读载荷；
  新增 `src/test-plan.cjs` 回归测试（20 项）。红队自审加固：unpacked 交换失败自动回滚、卸载清理
  残留备份；渲染包旧尾巴仅在尾部区域剥离（防止误删包中段代码）；校验函数兜底防错映射（歧义时
  拒绝猜测）；Plan A 锚点唯一性/结构校验补齐；`stopZcode` 自排除（修「借 ZCode 运行时」执行时
  关闭阶段自杀）。实测：ZCode 4.1.2.11125（内部构建与 v4 来源不同）自动适配安装成功，
  且修复后引擎对干净包重新生成的注入与已装产物逐字节一致；行为实测通过（拖文件夹到侧边栏
  自动新建项目，2026-12-02）。
- **v4**：首个版本，逐字节提取验证构建的注入载荷。

## 常见问题

**双击 install.bat 提示找不到 ZCode？**
把 ZCode.exe（安装目录里那个）直接拖进黑色命令行窗口，回车。

**拖文件夹没反应？**
确认拖到的是侧边栏（左侧项目/任务列表区域），并且是文件夹而不是快捷方式。

**被杀毒软件拦截？**
补丁会改写 Program Files 下的文件，属预期行为，请放行本目录。

**需要装 Node.js 吗？**
不需要。脚本借 ZCode 自带的运行环境执行。

## License

MIT（见 [LICENSE](LICENSE)）。欢迎转发；请勿将 ZCode 程序本体随本仓库分发。
