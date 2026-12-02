# AGENTS.md — 给 AI Agent 的操作契约

本仓库给 Windows 版 ZCode 安装「拖文件夹到侧边栏自动创建项目」补丁。
**支持所有 Windows 版 ZCode（不锁版本号，仅限 Windows）。** 引擎双轨适配：旧版精确锚点保真命中即装；
新版按语义锚点自动发现压缩标识符并生成注入代码（常见改名类更新可自动适配）；
两轨都不匹配的版本会安全拒绝（`NOT-ADAPTED`，未修改任何文件）。

## 安装（一条命令，幂等）

```powershell
powershell -NoProfile -Command "irm https://raw.githubusercontent.com/zhuoH27/zcode-dragdrop-patch/main/install.ps1 | iex"
```

**结果判定：以退出码 + `ZDP-RESULT:` 行为准（ASCII，任何控制台编码下均可靠）。**
中文输出仅为人读辅助，在 GBK 控制台可能乱码，不可作为判定依据。

| 退出码 | 契约行 | 含义 | 你的动作 |
|---|---|---|---|
| 0 | `ZDP-RESULT: INSTALLED` | 安装成功，ZCode 自动重启 | 成功；提醒用户先保存工作（安装会先关闭 ZCode） |
| 0 | `ZDP-RESULT: ALREADY-INSTALLED` | 已安装过，幂等无操作 | 视为成功，不要重复安装 |
| 2 | `ZDP-RESULT: NOT-ADAPTED` | 目标不受支持（非 Windows，或该版本内部结构两轨适配均不匹配），**未修改任何文件** | 停止，如实告知用户，勿用其他手段改 ZCode |
| 1 | `ZDP-RESULT: FAILED` | 失败（上方有详情），已自动回滚 | 报告输出内容；两次失败即如实上报，勿降级目标 |

## 验证

再运行一次安装命令（幂等，会输出 `ZDP-RESULT: ALREADY-INSTALLED`、exit 0），状态即结果。

最终验证是行为验证：拖一个**文件夹**到 ZCode **侧边栏**，出现「释放以添加项目」高亮后松手，
应自动以该文件夹创建/打开项目。拖**普通文件**到聊天框仍是附件（不应被拦截）。

## 卸载（一条命令）

```powershell
powershell -NoProfile -Command "irm https://raw.githubusercontent.com/zhuoH27/zcode-dragdrop-patch/main/uninstall.ps1 | iex"
```

- exit 0 + `ZDP-RESULT: UNINSTALLED` = 卸载成功（恢复安装时的备份，无损还原）。
- exit 0 + `ZDP-RESULT: NOT-INSTALLED` = 本来就没有补丁，视为成功。
- exit 1 + `ZDP-RESULT: FAILED` = 失败（如找不到备份），报告输出内容。

## 边界与安全

- 安装会改写 `resources\app.asar`（改前自动备份为 `app.asar.bak_<时间戳>`）；如原生模块目录
  `app.asar.unpacked` 有差异会一并替换（同样先备份，卸载/失败回滚时还原）；除此之外不碰任何文件。
- 安装/卸载会关闭并重启 ZCode（v5 起仅替换前短暂关闭）—— 仍先提醒用户保存未保存的工作。
- 若命令在 ZCode 进程树内执行（如在 ZCode 内置终端/agent 会话里直接跑一键命令），关闭 ZCode 时
  该执行会随之被杀，输出截断在「正在关闭 ZCode」——此时补丁尚未写入（安全，失败自动回滚）。
  改在 ZCode 外运行（如双击 `install.bat`）；事后可用同一命令幂等复核（`ALREADY-INSTALLED`）。
- 结果判定只认退出码与 `ZDP-RESULT:` 行；中文提示仅供人读，可能乱码。
- 需要写 `Program Files` 的权限：脚本会自动请求管理员提权；若被拒绝，提示用户「以管理员身份运行 PowerShell」后重试同一条命令。
- 杀软可能拦截（补丁会改写安装目录文件）：提示用户放行，属预期行为。
- 两次运行都失败时如实报告输出内容，不要降级目标（例如不要改为手动改文件）。

## 仓库结构

- `install.ps1` / `uninstall.ps1` —— agent 一键命令的实现
- `install.bat` / `uninstall.bat` —— 人类双击入口（本地完整包，不走网络）
- `tools/patch-core.cjs` —— 补丁引擎（定位/备份/注入/打包/校验/回滚；双轨适配）
- `src/` —— 引擎生成器与模板（make-patcher.cjs / patch-core.template.cjs）
- `src/test-plan.cjs` —— 双轨适配回归测试（fixture，不接触本机 ZCode；`node src/test-plan.cjs`）
