# AGENTS.md — 给 AI Agent 的操作契约

本仓库给 Windows 版 ZCode 安装「拖文件夹到侧边栏自动创建项目」补丁。
**支持版本：ZCode 4.1.2.11125（Windows）。** 引擎会自动校验适配性，其他版本会安全拒绝。

## 安装（一条命令，幂等）

```powershell
powershell -NoProfile -Command "irm https://raw.githubusercontent.com/zhuoH27/zcode-dragdrop-patch/main/install.ps1 | iex"
```

- 成功标志：输出 **「安装完成」**，ZCode 自动重启（会先关闭 ZCode，请提醒用户保存工作）。
- 已安装时输出 **「补丁已安装，无需重复」**，直接视为成功，不要重复安装。
- 输出 **「未适配」** = 目标 ZCode 版本不匹配，脚本已自动中止且**未修改任何文件**。
  此时停止操作并如实告知用户，不要尝试其他手段修改 ZCode。

## 验证

再运行一次安装命令（幂等，会输出「补丁已安装，无需重复」），或：

```powershell
powershell -NoProfile -Command "irm https://raw.githubusercontent.com/zhuoH27/zcode-dragdrop-patch/main/install.ps1 | iex"   # 状态即结果
```

最终验证是行为验证：拖一个**文件夹**到 ZCode **侧边栏**，出现「释放以添加项目」高亮后松手，
应自动以该文件夹创建/打开项目。拖**普通文件**到聊天框仍是附件（不应被拦截）。

## 卸载（一条命令）

```powershell
powershell -NoProfile -Command "irm https://raw.githubusercontent.com/zhuoH27/zcode-dragdrop-patch/main/uninstall.ps1 | iex"
```

成功标志：输出 **「卸载完成」**。恢复的是安装时自动创建的备份，可无损还原。

## 边界与安全

- 安装会改写 `resources\app.asar`（改前自动备份为 `app.asar.bak_<时间戳>`）；除此之外不碰任何文件。
- 安装/卸载会关闭并重启 ZCode —— 先提醒用户保存未保存的工作。
- 需要写 `Program Files` 的权限：脚本会自动请求管理员提权；若被拒绝，提示用户「以管理员身份运行 PowerShell」后重试同一条命令。
- 杀软可能拦截（补丁会改写安装目录文件）：提示用户放行，属预期行为。
- 两次运行都失败时如实报告输出内容，不要降级目标（例如不要改为手动改文件）。

## 仓库结构

- `install.ps1` / `uninstall.ps1` —— agent 一键命令的实现
- `install.bat` / `uninstall.bat` —— 人类双击入口（本地完整包，不走网络）
- `tools/patch-core.cjs` —— 补丁引擎（定位/备份/注入/打包/校验/回滚）
- `src/` —— 引擎生成器与模板（未来 ZCode 新版本重新适配用）
