# ZCode 拖拽建项目补丁（v4）

给 Windows 版 ZCode 增加一个功能：**把文件夹直接拖到侧边栏，松手即自动添加并打开项目**。

- 拖「文件夹」到侧边栏任意位置：出现蓝色虚线框 +「释放以添加项目」提示，松手即建项目
- 拖「普通文件」到聊天输入框：仍是原来的附件行为
- 侧边栏内拖动排序等原有操作不受影响
![Uploading image.png…]()

支持版本：**ZCode 4.1.2.11125（Windows）**。其他版本脚本会安全拒绝（不修改任何文件）。

## 安装

**Agent / 一条命令（推荐）：**

```powershell
powershell -NoProfile -Command "irm https://raw.githubusercontent.com/zhuoH27/zcode-dragdrop-patch/main/install.ps1 | iex"
```

> AI Agent 请按 [AGENTS.md](AGENTS.md) 的契约判定结果：退出码 + `ZDP-RESULT: INSTALLED / ALREADY-INSTALLED / NOT-ADAPTED / FAILED` 行（ASCII，任何控制台编码可靠）。

**人类 / 双击：** 下载本仓库（绿色按钮 Code → Download ZIP），解压后双击 `install.bat`。

> 安装会关闭并重启 ZCode，请先保存工作。改写 `Program Files` 需要管理员权限，脚本会自动请求提权。

**验证：** 拖一个文件夹到侧边栏，出现「释放以添加项目」后松手。

## 卸载

```powershell
powershell -NoProfile -Command "irm https://raw.githubusercontent.com/zhuoH27/zcode-dragdrop-patch/main/uninstall.ps1 | iex"
```

或双击 `uninstall.bat`。安装时会自动备份 `app.asar.bak_<时间戳>`，卸载即无损还原。

## 它如何工作

对本机已安装的 ZCode 现场打补丁，共三处注入（约 4KB）：

1. 主进程：增加一个「打开工作区」接口（复用 ZCode 自身的项目打开链路）
2. 预加载脚本：增加一个桥接函数
3. 界面脚本：增加一段拖放处理（判目录、高亮提示、调用桥接）

安装前自动备份、每步校验、任何失败自动回滚。本仓库不含任何 ZCode 程序代码，
补丁由脚本在你的电脑上对已安装的 ZCode 生成。ZCode 升级后补丁会失效，重新运行安装即可；
若提示「未适配」说明新版内部结构有变，需等补丁更新。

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
