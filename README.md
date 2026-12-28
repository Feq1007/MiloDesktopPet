# Milo 桌面宠物

![Milo](assets/milo-icon.png)

一只基于 **Milo 银虎斑礼服猫** 素材包制作的 3D 桌面宠物，运行于 Windows（Electron + Three.js），完全离线，无需联网即可互动。

## 功能亮点

- **部位互动**：左键点击耳朵、爪子、尾巴、肚皮等不同部位，触发 20 条动作之一并显示气泡台词（如击掌、挥手、伸懒腰、跳舞、鞠躬等）
- **桌面散步**：小猫在窗口内平滑来回踱步，到边界会停顿歪头、自动转身朝内，散步中悬停鼠标会停下看你
- **拖拽抱起**：按住小猫可拖动到任意位置，拖动时自动暂停散步，方便安置
- **双击欢呼**：双击触发 Cheer 动作
- **右键菜单 / 系统托盘**：切换动作、散步、气泡台词、始终置顶、体型、开机自启、回到默认位置、退出
- **四档体型**：迷你 40% / 小 80% / 标准 100% / 大 125%，切换时保持猫的屏幕中心不变
- **鼠标智能穿透**：只有指针落在猫身上时才接管鼠标，其余区域直接穿透到桌面，不影响其他窗口操作
- **设置持久化**：体型、位置、置顶、散步、气泡、开机自启等设置自动保存到 `%APPDATA%\MiloDesktopPet\settings.json`

## 快速开始

### 方式一：使用一键启动脚本（自带运行时）

把 Electron 运行时解压到项目根目录的 `runtime/` 文件夹（需包含 `electron.exe` 及配套 `.dll` / `.pak` / `locales/` 等文件），然后双击：

```text
启动 Milo 桌面宠物.bat
```

### 方式二：通过 npm 安装 Electron

```bash
npm install
npm start
```

也可以直接双击 `启动 Milo 桌面宠物.bat`，脚本会优先使用 `runtime/electron.exe`，找不到时自动使用 `node_modules/electron/dist/electron.exe`。

> 运行时版本：Electron 44.11.6。`runtime/` 因体积较大未纳入仓库（.gitignore 已排除）。

## 操作说明

| 操作 | 效果 |
| --- | --- |
| 左键点击猫 | 按部位触发对应动作与气泡台词 |
| 按住拖动 | 抱起并移动位置（自动暂停散步） |
| 双击 | 欢呼动作 |
| 鼠标悬停 | 散步中停下歪头看你 |
| 右键 / 托盘图标 | 打开功能菜单 |

## 目录结构

```text
DesktopPet/
├── main.js                    # Electron 主进程：窗口、托盘、菜单、鼠标穿透、设置持久化
├── preload.js                 # 安全的 IPC 桥接
├── pet.html                   # 打包后的自包含页面（含 Three.js）
├── 启动 Milo 桌面宠物.bat      # 一键启动脚本
├── package.json
├── assets/
│   ├── Milo_Moves.glb         # 原始高模（223,980 三角形，20 条动画）
│   ├── Milo_Moves_Lite.glb    # 减面版（73,012 三角形，默认加载）
│   ├── actions.json           # 动作与气泡台词配置
│   └── milo-icon.png          # 托盘 / 应用图标
└── src/
    ├── pet.html / pet.js      # 渲染页面与交互逻辑源码
    ├── build.cjs              # 用 esbuild 打包生成根目录 pet.html
    └── optimize-glb.cjs       # 离线减面脚本（@gltf-transform + meshoptimizer）
```

## 关于性能

原始模型约 22.4 万三角形、5 盏方向光，对迷你桌面宠物偏重。`src/optimize-glb.cjs` 在**不修改原模型**的前提下，离线生成 `Milo_Moves_Lite.glb`：三角形降至约 7.3 万（1/3），骨骼、蒙皮权重、UV、贴图与全部 20 条动画完整保留；配合 3 盏方向光与 `pixelRatio = 1`，实测稳定约 75fps。

如需改回原始模型，把 `main.js` 中 `get-glb` 返回的 `Milo_Moves_Lite.glb` 改为 `Milo_Moves.glb` 并重启即可。

## Android 悬浮窗版

`android/` 目录下是同款小猫的 **Android 悬浮窗 App**（包名 `com.feq1007.milopet`，Android 8.0+）：

- 使用 `TYPE_APPLICATION_OVERLAY` + 前台服务实现全局悬浮，透明 WebView 复用桌面版的 `src/pet.js` 与 Lite 模型，点按部位互动、拖拽换位置、散步、气泡、四档体型全部保留
- 气泡作为独立悬浮窗放在猫咪右侧，箭头向左指向猫咪，不遮挡猫；右侧空间不足时自动翻到左侧
- 首次打开需手动授权「悬浮窗权限」；下拉通知栏可快速开关散步、触摸穿透或关闭
- 应用内捕获未处理异常并保存到「查看崩溃日志」按钮，便于定位机型兼容问题
- 构建：`cd android && gradle assembleRelease`，产物在 `android/app/build/outputs/apk/release/app-release.apk`（约 18MB，已签名）
- 重新生成移动端页面：先 `node src/build-android.cjs`，再构建 APK
- 签名密钥库保存在本地 `android/keystore/milo-pet.jks`（未入库），升级安装需沿用同一密钥

## 素材说明

3D 模型、材质贴图与动作均来自本地 `Milo_Tabby` 素材包，仅用于个人桌面宠物展示。
