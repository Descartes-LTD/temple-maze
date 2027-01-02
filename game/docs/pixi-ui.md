# Pixi UI（baseline-pixi 分支）

玩家界面现在默认由 PixiJS 渲染，目标是和 Three.js 画面使用同一套深青玻璃、金色檐线、TempleSerif 标题与青色高亮的视觉语言，同时保留旧 DOM/CSS 作为回退与测试桥。

## 使用方式

- 默认（无参数）：Pixi 渲染庇护所、游戏内 HUD、倒计时、暂停/结算菜单、训练教学 HUD、教学菜单与练习台。
- `?ui=dom`：显式使用旧 DOM/CSS 界面；现有 DOM 回归 smoke 全部走这个入口。
- `?ui=dom&mode=2d` / `?mode=lab`：baseline 开发工具仍按原逻辑工作。

## 代码结构

| 文件 | 作用 |
|---|---|
| `src/render/pixi/kit.ts` | 共享 UI 基础层：色板、字体、文本、面板、按钮、SVG→纹理、滚动视图、点击/拖动保护 |
| `src/render/pixi/PixiSanctuary.ts` | Pixi 庇护所：选关/模式/出征、试炼庭、合成工坊、图鉴、挑战记录、设置；`@pixi/ui` Slider 用于音量 |
| `src/render/pixi/PixiGameUI.ts` | Pixi 游戏内 HUD：数据面板、目标横幅、小地图（Canvas2D 纹理）、方向键、道具栏/锤子、倒计时、Toast、暂停/结算、训练教学 |
| `src/render/pixi-base.css` | 默认 Pixi 路径仅保留的 CSS：字体、画布/容器布局、WebGL 丢失提示 |
| `src/render/pixi-hud.css` | 在 `.pixi-ui` 下隐藏旧 DOM HUD 节点 |
| `src/render/TempleApp.ts` | UI 选择（`?ui=dom` 回退）、生命周期、把 Pixi 输入接回游戏逻辑；Pixi 模块动态加载 |

旧 DOM 节点在默认路径下仍由 `TempleApp` 更新，作为 HUD/训练文本与按钮动作的状态/测试桥；Pixi 每帧读取并在画布上绘制，玩家看不到这些节点。`?ui=dom` 仍加载完整的旧 CSS 并走原 DOM 交互。

## 验证

在 `game/` 下：

```powershell
pnpm typecheck
pnpm test
pnpm build
pnpm smoke:pixi            # 默认 Pixi：庇护所页面、真实点击页签、出征交接
pnpm smoke:pixi-hud        # 默认 Pixi：真实点击暂停/继续、按住方向键移动
pnpm smoke:pixi-training   # 默认 Pixi：试炼菜单、真实点击 Start practice、教学 HUD
# 旧 DOM 回退（脚本内部自动附加 ?ui=dom）
pnpm smoke:qin
pnpm smoke:campaign
pnpm smoke:training
pnpm smoke:worlds
pnpm smoke:3d
pnpm smoke:ui
pnpm smoke:release
```

## 当前限制 / 后续工作

- 默认路径仍依赖隐藏 DOM 节点作为状态/测试桥；后续可把状态直接传给 Pixi 并移除 DOM 中间层。
- 无障碍语义层尚未重建（当前 Pixi 画布没有可被屏幕阅读器读取的按钮树）。
- baseline 非战役调试菜单、WebGL 上下文丢失提示仍为 DOM（极少触发，保留作安全回退）。
- 新增 `pixi.js`、`@pixi/ui` 依赖并已更新 `public/notices.txt`；`pnpm-lock.yaml` 已更新。
- 发布分支（`release/gamemonetize`、`release/y8`）尚未合并本分支，合入后需重新构建、`portal:pack` 与 `smoke:portal`。
