# 15 · 门户发布（GameMonetize / Y8）

| 项目 | 内容 |
|---|---|
| 状态 | baseline 平台层已就绪；`release/gamemonetize`、`release/y8` 已创建（当前与 baseline 同代码，适配器待加） |
| 关联文档 | [13 · 发布候选](13-release.md) · [14 · 代码架构](14-architecture.md) |

---

## 1. 分支模型

| 分支 | 内容 | 修改方式 |
|---|---|---|
| `baseline` | 共享游戏代码 + 平台接口层（`game/src/platform/`），不含任何厂商 SDK | 日常开发都提交到这里 |
| `release/gamemonetize` | baseline + GameMonetize 适配器 + `game/portal.config.json` + 站点说明 | 只通过 `git merge baseline` 更新；站点专属内容只**新增**文件 |
| `release/y8` | baseline + Y8 适配器 + `game/portal.config.json` + 站点说明 | 同上 |

三条不变量：

1. **发布分支相对 baseline 只做加法**。允许新增：`game/src/platform/adapters/<platform>/**`、`game/portal.config.json`、`game/docs/portal-<platform>.md`。不要修改 `package.json`（版本号每次发布都在变）、`index.html`、`main.ts`、`TempleApp.ts`、`vite.config.ts`、`pnpm-lock.yaml`。
2. **站点差异只进适配器和 `portal.config.json`**。共享行为需要调整时，先在 baseline 用 hook/配置实现，再合并到发布分支。
3. **不反向合并**：发布分支互不合并、不合回 baseline；不 rebase 或 force-push 已发布的发布分支。

SDK 以脚本方式动态加载（GameMonetize 为 `https://api.gamemonetize.com/sdk.js`，Y8 为 `https://cdn.y8.com/minimal-sdk/2-0/y8.min.js`），因此适配器不需要给 `package.json` 加依赖。

## 2. baseline 已经准备好的内容

| 位置 | 作用 |
|---|---|
| `game/vite.config.ts` | 读取可选的 `game/portal.config.json`，注入 `__PORTAL__`，设置 `base`；门户模式移除 PWA manifest / apple-touch 链接并把 HTML 根绝对路径改为相对路径 |
| `game/src/platform/portal.ts`、`env.d.ts` | 构建期 `__PORTAL__` 配置类型与读取 |
| `game/src/platform/types.ts` | `PlatformAdapter` / `PlatformHost` / `RunContext` / `RunEndReason` |
| `game/src/platform/index.ts` | 用 `import.meta.glob` 按平台 id 选适配器，找不到回退 `none`；所有调用隔离异常，SDK 故障不会阻断游戏 |
| `game/src/platform/adapters/none/index.ts` | baseline 的空实现 |
| `game/src/main.ts` | 3D 路径先 `platform.init(host)` 再 `start`；`?mode=2d` 不初始化平台；门户构建不注册 service worker |
| `game/src/render/TempleApp.ts` | `ready()`：主界面可交互后；`runStart()`：`depart()` 内先等平台广告闸门再开始倒计时；`runEnd()`：结算 `result`、放弃 `abandon`、重开前放弃 `restart`；`setAdPaused` 只冻结输入/模拟/音频，不改变玩家暂停和结算状态 |
| `game/scripts/offline-build.mjs` | `offline: false` 时跳过生成 `sw.js` |
| `game/scripts/pack-portal.mjs` | 校验 dist 并打包 `releases/<platform>/temple-maze-<platform>-<version>.zip`（零依赖 ZIP，根目录直接含 `index.html`） |
| `game/scripts/portal-smoke.mjs` | 子路径托管 + 模拟 SDK 冒烟：启动、首次出征广告闸门、SDK 被拦截时的降级 |
| `.github/workflows/build.yml` | baseline / PR：typecheck + test + build；`release/**` 且存在 `portal.config.json` 时额外打包 ZIP 并上传 artifact |

触发约束：训练、回放、`?mode=lab`、`?mode=2d` 不触发 `runStart` / `runEnd`；恢复存档继续的征程不触发 `runStart`（页面加载不弹广告），但结束时会补一次 `runEnd`。广告只应放在自然断点（开始出征前、结算页、放弃回主界面时）。

## 3. `portal.config.json` 与门户构建

发布分支新增 `game/portal.config.json`，baseline 其它文件不动：

```jsonc
// release/gamemonetize
{
  "platform": "gamemonetize",
  "gameId": "你的 GameMonetize Game ID",
  "base": "./",
  "offline": false
}
```

```jsonc
// release/y8
{
  "platform": "y8",
  "appId": "你的 Y8 App ID",
  "gameId": "你的 Y8 Game ID",
  "base": "./",
  "offline": false
}
```

| 配置 | baseline（无文件） | 发布分支 |
|---|---|---|
| `base` | `/` | `./` |
| `offline` | `true`（注册 SW、保留 manifest） | `false`（不注册 SW、不生成 `sw.js`、去掉 manifest 链接） |
| 平台适配器 | `none` | `src/platform/adapters/<platform>/index.ts` |

`portal.config.json` 中的 id 会打进产物，本身是公开值，不是密钥。`pack-portal.mjs` 会强制要求：`base: "./"`、`offline: false`、真实 id、`dist` 中存在本平台 SDK host 且不存在另一平台的 host、HTML/CSS 无根绝对路径、无 `sw.js`、工作区干净。

## 4. 适配器落点（后续在发布分支实现）

- GameMonetize：`init` 设置 `window.SDK_OPTIONS = { gameId, onEvent }` 并动态插入 sdk.js；`SDK_GAME_PAUSE` / `SDK_GAME_START` 映射到 `host.setAdPaused(true/false)`；`runStart` / `runEnd` 调 `sdk.showBanner()`（带超时兜底）；`SDK_READY` 或超时后 resolve。奖励广告本期不做。
- Y8：`init` 动态插入 `y8.min.js`，等 `y8sdk.ready` 后 `init({ appId, autoLogin: false }, { gameId, preloadAdBreaks: "auto" })`；`runStart` 首次出征用 `showAd({ type: "start" })`，之后用 `type: "next"`；`runEnd` 用 `type: "next"`；`beforeAd` / `afterAd` 调 `host.setAdPaused`，`adBreakDone` 后 resolve；`adBreakDone.info.breakStatus` 只记日志不抛错。

## 5. 更新流程

```powershell
# 1) 在 baseline 开发并提交、推送
git switch baseline
git pull --ff-only
#  ... 修改、pnpm test、pnpm build、提交 ...
git push origin baseline

# 2) 把 baseline 合并进某个发布分支（两个站点各自独立执行）
git switch release/gamemonetize
git merge --no-ff baseline -m "Merge baseline into gamemonetize release"
pnpm --dir game install --frozen-lockfile
pnpm --dir game typecheck
pnpm --dir game test
pnpm --dir game build
pnpm --dir game portal:pack
pnpm --dir game smoke:portal              # 需要 Chrome；设置 CHROME_PATH
git tag gamemonetize/v0.7.0
git push origin release/gamemonetize --tags
```

- 合并冲突若出现在 baseline 拥有的共享文件上，说明不变量 1 被破坏：中止合并，共享文件保留 baseline 版本，再单独提交适配器修复。
- 平台接口升级通常会自动合并成功，但发布分支上的 `typecheck` 会暴露适配器类型不匹配，按需更新适配器即可。
- 站点专属热修只改适配器、`portal.config.json`、站点文档；必须改共享逻辑时先改 baseline 再合并下来。

## 6. 发布物与验收

- ZIP 输出到 `releases/<platform>/`（根 `.gitignore` 已忽略 `releases/*/`），ZIP 根直接包含 `index.html` 与所有文件；版本、commit、sha256 由脚本打印。
- `portal-smoke` 覆盖：`/portal/` 子路径下无 404、无未预期外链、SDK 脚本与 init 调用、点击「出征」经过 `runStart` 广告闸门后进入倒计时、SDK 被拦截时仍能启动并出征。
- `smoke:release`（依赖旧 DOM 界面）已随 `baseline-pixi` 的界面迁移删除；baseline / web 构建的浏览器门槛改为 `smoke:pixi`、`smoke:pixi-hud`、`smoke:pixi-training`，规则与构建仍由 `typecheck`、`test`、`build` 把关。门户分支关闭了 SW 且使用相对路径，以 `portal-smoke` + 门户后台验证为准。
- 门槛：`typecheck`、`test`、`build`、`pack-portal`、`portal-smoke` 全过，再做门户后台验证：GameMonetize 上传 ZIP → Verify Game → Request Activation；Y8 先建游戏拿到 appId/gameId 写入配置后再构建上传，并在门户页面实测广告时机与静音。
