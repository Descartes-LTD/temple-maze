# 14 · 代码架构与维护说明（baseline）

| 项目 | 内容 |
|---|---|
| 对应构建 | 0.8.0（规则 0.8） |
| 状态 | 代码结构与自动验收说明；实现以源码和测试为准 |
| 关联文档 | [00 · 快速上手](00-quick-start.md) · [03 · 核心玩法](03-game-design-skeleton.md) · [06 · 实现阶段](06-implementation-phases.md) · [07 · 资产与本地化](07-assets-and-localization.md) · [08 · 程序化迷宫](08-procedural-maze.md) · [13 · 发布候选](13-release.md) |

---

## 1. 入口与运行分层

- `game/src/main.ts` 是唯一入口：先初始化 i18n；生产构建在离线启用时注册 `/sw.js`（门户构建 `portal.offline === false` 时不注册）；`?mode=2d` 加载 Canvas 2D `DebugApp`，默认加载 Three.js `TempleApp`。3D 路径先 `platform.init(app.platformHost)` 再 `app.start()`；3D 初始化失败时提供 `?mode=2d` 降级链接。
- `game/src/platform/` 是平台接口层：`portal.ts`/`env.d.ts` 读取构建期 `__PORTAL__`，`types.ts` 定义适配器契约，`index.ts` 用 `import.meta.glob` 选中 `adapters/<platform>/index.ts` 并在缺失时回退 `none`。baseline 只有 `none` 适配器；`release/gamemonetize`、`release/y8` 分支各自新增适配器目录与 `game/portal.config.json`，不改 baseline 文件。训练、回放、`?mode=lab` 与 `?mode=2d` 不触发平台生命周期。
- `game/src/render/TempleApp.ts` 负责浏览器壳层：驱动 `requestAnimationFrame`、连接存档/出征、音频、场景和小地图，并把纯状态快照交给 Pixi。玩家界面全部由 `render/pixi/` 渲染（`PixiSanctuary` 庇护所、`PixiGameUI` HUD/暂停/结算/训练）；旧 DOM/CSS 界面与 `?ui=dom` 回退已删除，DOM 只保留 `#temple` 容器和 `#world` 画布。规则逻辑不在这里。详见 [Pixi UI](../game/docs/pixi-ui.md)。
- `game/src/core/` 是纯 TypeScript 规则与数据层，不依赖 Three.js；同一份核心同时服务 3D 正式流程和 2D 调试场。
- `game/src/render/` 负责 Three.js 场景、相机、视野判定、程序化资源、音频、小地图/标记、Pixi 玩家界面和程序化插图。
- `game/src/data/levels/` 保存关卡参数、固定种子布局、试炼房间和调试场配置；`src/i18n/` 保存 en / zh-CN 文案。

## 2. 核心规则模块

| 模块 | 职责 |
|---|---|
| `core/config.ts` | 速度、脚步、道具、品级、难度、守卫参数与奖励配置；`LOGIC_HZ = 60` |
| `core/grid.ts` | 方向、格坐标、四邻接、BFS 最短距离 |
| `core/rng.ts` | mulberry32 确定性随机数与字符串到种子的映射 |
| `core/types.ts` | 难度、道具、关卡、运行结果等共享类型 |
| `core/level.ts` | 关卡结构校验、特殊点校验、金币推导、资产清单校验 |
| `core/levelGenerator.ts` | 带环编织迷宫、地标/特殊点放置、绕行检查、奖励支路与校验重试 |
| `core/engine.ts` | `GameEngine`：固定步长模拟、移动、感知、守卫 AI、道具、碰撞、最后疯狂、计分与结算 |
| `core/inventory.ts` | 五档堆叠、全有或全无添加、3 合 1 合成、移除/计数 |
| `core/progress.ts` | 进度记录、失败/成功进度回写、挑战分数命名空间 |
| `core/save.ts` | 存档 v3、v2 迁移、校验、备份/镜像、多标签页保护 |
| `core/campaign.ts` | 出征生命周期：装备、出发、输入日志、检查点恢复、结算 |
| `core/training.ts` | 试炼庭独立流程；不写入正式进度与正式资源 |

### 2.1 引擎确定性约束

- `GameEngine.tick(dt, beforeStep)` 把外部时间转换为 60 Hz 逻辑步；`beforeStep(step)` 在每一步模拟前执行，回放只提交按键、道具和锤击命令，不写位置。
- 每个运行种子派生独立 RNG 流：`dolls`（替身传送）、`exit`（出口选择）、`wall`（隐藏墙候选）、`key`（钥匙候选）、`stands`（道具台及奖励支路）。不要把一个流的结果复用于另一个用途。
- `previousPlayerPose`、`logicStep`、`stepFraction` 只供表现层做移动插值；碰撞、拾取、控制和胜负都以逻辑步为准。
- `lockTarget(isVisible)` 是 HUD 高亮与实际施法的共同锁定入口：先按疯狂/追踪/巡逻优先级，再按玩家到目标的 BFS 距离排序；它不消耗道具。
- `useItem` 的 `isVisible(tile, guardian)` 由调用方注入：3D 使用 `TempleView.visible`，2D 调试场使用全可见 stub。不要在两个地方复制可见性判断。

## 3. 关卡数据流

- `data/levels/balance.ts` 定义五座神殿的难度基准参数、固定地图尺寸（普通/困难为 `19 + 4 × 关卡序号`，挑战为 43×43）以及 `layoutSpec`。
- `data/levels/campaign.ts`：
  - 普通/困难读取 `data/levels/frozen/*.json` 的冻结布局；
  - 挑战按 `layoutSpec` 和本次运行种子调用生成器；
  - 最后叠加该神殿/难度的 `baseParams`。
- `data/levels/debugArena.ts` 提供 31×31 固定种子调试场和 43×43 自由试炼挑战配置，供 `?mode=lab` 与 `?mode=2d` 使用。
- 修改关卡规则或生成器时先跑 `pnpm whitebox:check`；冻结布局与生成器/路线不一致会失败。不要直接修改生成后的 JSON 而不更新来源种子与测试。

## 4. 存档与出征

- 主键：`temple-maze.save`；结构 `Save v3`：`progress`、`language`、`mode`、`temple`、`locker`、`pack`、`discovered`、`active`、`bestEquipment`。
- 读档顺序：解析主档 → 校验进度与活动检查点 → 若主档损坏则尝试 `.last-good` 镜像 → 备份损坏内容（`.backup.<timestamp>`）后恢复；无法备份时停止写入，仅在内存中继续。
- 活动出征只记录规则版本、种子、初始道具、已接受命令及其逻辑步。`Campaign.restore()` 通过重放命令重建引擎，保证窗口尺寸变化不改变旧施法目标。
- 进度记录：星级、历史边色、钥匙/遗物按难度 × 关卡保存；挑战最佳分按 `CHALLENGE_RULES_VERSION:levelId:seed` 分开，挑战起始装备快照存于 `bestEquipment`。
- 修改规则版本、供给顺序、计分或生成逻辑并使旧挑战成绩不可比时，提升 `core/progress.ts` 的 `CHALLENGE_RULES_VERSION`，同时补迁移/历史查看测试。

## 5. 3D 视图、定位与质量

- `render/view.ts` 的 `TempleView` 固定北朝上：相机高 14m、水平后退 10m、垂直 FOV 40°，跟随时间常数 0.17s，距离超过 3 格直接跟随。`resize` 只影响投影，不旋转相机。
- B 方案可见性：
  1. `project(position(guard), 0.95)` 的 NDC 必须在画面范围内且深度有效；
  2. `clearSight(grid, player.tile, guard.tile)` 沿格心线段检查全部经过的格子，斜穿墙角时要求两侧都可走。
  墙体前景削减/淡化只服务画面，不改变以上逻辑判定。
- `playerPosition()` 只展示已经完成的移动区间，不预测拾取和跨墙；替身传送直接切到落点。
- `render/scene.ts` 把同主题资源按批次实例化，地面/墙体只渲染相机附近窗口；`VIEW.maxDpr = 1.6`，并以约 240 万像素封顶。连续两次采样低于 35 FPS 后进入 compact 模式，降低 DPR、关闭 bloom/阴影和部分光效。
- 主题切换、图形上下文丢失/恢复、DPR 和小地图尺寸均由 `TempleApp`/`TempleScene` 管理；不要绕过 `scene.restoreGraphics()` 直接恢复渲染器状态。

## 6. 资源、文案与构建

- 所有可见文案使用 `src/i18n/locales/en.json` 与 `zh-CN.json` 的 key；`en` 是源文案，`zh-CN` 为内置可选语言。功能文字不烘焙进贴图。
- `src/render/assets.ts` 与 `src/render/procedural/` 是程序化资产的来源；`scripts/art-catalog.mjs` 导出 [P7 资产清单](p7/assets.json)，不能只改清单而不改 provider。
- 运行依赖许可由 `scripts/notices.mjs` 生成到 `public/notices.txt`；字体子集 `public/fonts/temple-serif.woff2` 使用 Noto Serif SC 子集，许可见 `public/fonts/OFL.txt`。
- 常用命令（在 `game/` 下执行）：

| 命令 | 检查内容 |
|---|---|
| `pnpm test` | 规则、生成器、回放、存档、资产和文案测试 |
| `pnpm typecheck` | TypeScript 严格检查 |
| `pnpm build` | 类型、资产、许可、文案、Vite 构建、离线 SW、资产清单 |
| `pnpm whitebox:check` | 冻结地图、翻译表、关卡与生成器相关测试 |
| `pnpm smoke:portal` | 仅发布分支：子路径托管 + 模拟 SDK 冒烟（启动、出征广告闸门、SDK 拦截降级） |
| `pnpm portal:pack` | 仅发布分支：校验 `dist` 并打包 `releases/<platform>/` ZIP（零依赖） |
| `pnpm smoke:pixi` / `smoke:pixi-hud` / `smoke:pixi-training` | Pixi 庇护所、游戏内 HUD、训练界面的浏览器回归 |
| `pnpm smoke:ui` | baseline 的 `?mode=2d` 2D 调试场回归（不属于玩家界面） |

开发服务不注册离线缓存；`pnpm build` 后可自行运行 `pnpm preview` 验证生产构建。依赖旧 DOM 界面的 `smoke:release` / `smoke:3d` / `smoke:worlds` / `smoke:qin` / `smoke:campaign` / `smoke:training` 已随 DOM 界面删除，玩法覆盖由 `pnpm test` 与三组 Pixi 浏览器冒烟承担。Headless Chrome 使用软件渲染，因此性能数字不等于手机真机数据。

## 7. 维护检查清单

- 改规则数值：先确认是否属于规则版本变化；补引擎/配置测试，必要时提升 `CHALLENGE_RULES_VERSION`。
- 改地图或生成器：更新 `balance.ts` 和冻结数据，运行 `pnpm whitebox:check` 与生成器测试。
- 改存档字段：提升 `Save.version`，保留 v2/v3 迁移、损坏备份和过期页面保护，更新 `tests/campaign.test.ts` 与 `tests/assets.test.ts`（如涉及资源）。
- 改文案：同时改 en / zh-CN，运行 `pnpm i18n:export`；涉及字体字符时重新生成字体子集并做缺字检查。
- 改资源/主题：更新程序化 provider，运行 `pnpm art:export` 与 `pnpm check:assets`；外部 GLB 需登记来源、许可和预算。
- 发布前：按 [13 · 发布候选](13-release.md) 的“发布前待验”完成真机、真人试玩与合规复核；自动检查通过不等于发布验收完成。
