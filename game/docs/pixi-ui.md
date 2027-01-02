# Pixi UI（baseline-pixi 分支）

玩家界面全部由 PixiJS 渲染：庇护所、游戏内 HUD、倒计时、暂停/结算菜单、训练教学 HUD、教学菜单与练习台。视觉沿用深青玻璃、金色檐线、TempleSerif 标题与青色高亮，和 Three.js 场景、Canvas2D 小地图共用同一套语言。

旧 DOM/CSS 玩家界面、`?ui=dom` 回退、调试入口和观看回放功能已经删除。`TempleApp` 不再生成、查询或写入任何 HUD/菜单/训练 DOM 节点，鼠标、触摸、键盘操作都经过 Pixi 控件回调进入游戏逻辑。

## 页面结构

玩家页面的视觉 DOM 只剩画布容器（另有下述 Pixi 无障碍语义层）：

```html
<div id="app">
  <main id="temple"><canvas id="world"></canvas></main>
</div>
```

- `#world` 是 Three.js 场景画布。
- `#pixi-hud`（`PixiGameUI`）与 `#pixi-ui`（`PixiSanctuary`）两张 Pixi 画布由渲染器自己创建并追加到 `body`。
- 小地图与守卫标记仍由 `Overlay` 画在**离屏** `HTMLCanvasElement` 上，再作为纹理交给 Pixi；它们不进入 DOM，也不是界面节点。
- 可访问性由 PixiJS 自带的 `AccessibilitySystem` 提供：被标记的控件会生成透明的原生 `<button>` 语义节点（带 `aria-label`、可 Tab 聚焦、Enter/Space 激活），`pointer-events: none`，不承担视觉呈现或状态存储。这是唯一由 Pixi 生成的界面 DOM 层。
- `src/render/pixi-base.css` 只保留字体、`#app`/`#temple`/`#world` 布局和 `#temple.challenge` 宽高约束。
- 玩家路径没有其他样式表；旧样式表已删除。

## 数据流

`TempleApp` 是唯一的状态与行为所有者，Pixi 不读取任何 UI DOM：

1. `hudState(): HudState` 每帧从 `GameEngine`、`Campaign`、`TrainingSession`、`Preferences` 等生成纯数据快照，包含数值、目标、地图图例、道具格、倒计时、Toast、暂停/结算菜单、教学菜单等。
2. `PixiGameUI` 每隔一个 tick 调用注入的 `getState()`，在画布上按需重建控件；点击/长按按钮时调用注入的 `onAction(id)`、`hold`、`release`、`cast`、`drop`。
3. `PixiSanctuary` 通过构造参数拿到 `Campaign`、`depart`、`changeLanguage`、`train`、音频、偏好和守卫肖像回调，按钮直接调用这些回调。
4. `TempleApp.hudAction()` 把动作 id 路由回原有的 `pause()`、`depart()`、`requestReturn()`、`lessonAction()` 等逻辑，玩法规则仍在 `src/core`。
5. 训练菜单/教学 HUD/练习台的文案由 `trainingView.ts` 从 `TrainingSession` 生成纯数据（`LessonHudState`、`TrainingModalState`），不生成 HTML。

## 代码结构

| 文件 | 作用 |
|---|---|
| `src/render/pixi/kit.ts` | 共享 UI 层：色板、字体、文本、面板、按钮、SVG→纹理、滚动视图、点击/拖动保护、无障碍按钮标记 |
| `src/render/pixi/hudTypes.ts` | `TempleApp` 与 `PixiGameUI` 之间的纯状态/动作类型 |
| `src/render/pixi/PixiSanctuary.ts` | Pixi 庇护所：选关/模式/出征、试炼庭、合成工坊、图鉴、挑战记录、设置；`@pixi/ui` 的 `Slider` 用于音量 |
| `src/render/pixi/PixiGameUI.ts` | Pixi 游戏内 HUD：数据面板、目标横幅、小地图（Canvas2D 纹理）、方向键、道具栏/锤子、倒计时、Toast、暂停/结算、教学界面 |
| `src/render/trainingView.ts` | 从 `TrainingSession` 生成教学 HUD/菜单/练习台数据（无 HTML） |
| `src/render/pixi-base.css` | 玩家路径唯一的样式表：字体、画布容器、challenge 宽高 |
| `src/render/TempleApp.ts` | 生命周期、输入、音频、存档、场景、状态快照与动作路由；Pixi 模块动态加载 |

测试专用只读入口：`window.__pixiHub`（庇护所动作/页面）、`window.__pixiHud`（HUD 最新状态快照、动作派发）和 `window.__temple`（玩家所在格子）。这些桥只在 `import.meta.env.DEV` 下定义，生产构建会整段剔除；它们不创建或读取任何界面 DOM。

## 验证

在 `game/` 下：

```powershell
pnpm typecheck
pnpm test
pnpm build
pnpm smoke:pixi            # 默认 Pixi：庇护所页面、真实点击页签、出征交接
pnpm smoke:pixi-hud        # 默认 Pixi：真实点击暂停/继续、按住方向键移动
pnpm smoke:pixi-training   # 默认 Pixi：试炼菜单、真实点击 Start practice、教学 HUD
pnpm smoke:portal          # 仅发布分支：子路径托管 + 模拟 SDK 冒烟
```

旧的 DOM 界面回归脚本（`smoke:qin`、`smoke:campaign`、`smoke:training`、`smoke:worlds`、`smoke:3d`、`smoke:release`）依赖已经删除的 DOM 节点，因此已一并移除。它们的玩法覆盖由 `pnpm test` 的规则/关卡/存档单测与三组 Pixi 浏览器冒烟承担；发布分支的 `smoke:portal` 使用发布构建与可访问性按钮驱动。

`pnpm build` 结束时运行 `scripts/check-dist.mjs`，拒绝产物中出现测试桥、调试路由、调试界面 chunk、source map 或已知测试文案。

## 当前限制 / 后续工作

- 按钮、选关台卡、复选框、暂停/地图/方向键/道具格/锤子都通过 AccessibilitySystem 暴露为原生可访问控件；屏幕阅读器可聚焦并激活。音量滑杆除鼠标/触控拖动外，还提供可访问的“降低音量/提高音量”按钮，每次调整 5%，可访问名称会读出当前百分比。
- 放弃/重开出征和清除试炼勾选使用 Pixi 确认弹窗，没有 `window.confirm` 等原生阻塞对话框。
- WebGL 上下文丢失提示由 `PixiGameUI` 的 `lost` 层绘制，不再有 DOM 遮罩。
- 观看回放、调试入口与测试桥均不进入生产包；相关源码、脚本和旧资源已删除。
- 新增 `pixi.js`、`@pixi/ui` 依赖并已更新 `public/notices.txt`；`pnpm-lock.yaml` 已更新。
- 发布分支（`release/gamemonetize`、`release/y8`）尚未合并本分支，合入后需重新构建、`portal:pack` 与 `smoke:portal`。
