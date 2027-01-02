# GameMonetize 门户分支

| 项目 | 内容 |
|---|---|
| 分支 | `release/gamemonetize`（基于 baseline，仅做加法） |
| 平台 | GameMonetize，SDK `https://api.gamemonetize.com/sdk.js` |
| Game ID | `krukhslgm3fgurx5jukp2p5t1rw2zmn1`（见 `game/portal.config.json`） |
| 适配器 | `game/src/platform/adapters/gamemonetize/index.ts` |

## 广告位（已确认）

| 断点 | 基线钩子 | 行为 |
|---|---|---|
| 开始出征前（每次正式出征） | `runStart` | 调 `sdk.showBanner()`。600ms 内广告未开始则直接放行出征；广告已开始则等 `SDK_GAME_START` 后再开始倒计时（兜底 60s）。 |
| 结算页（通关/失败） | `runEnd`，`reason: "result"` | 调 `sdk.showBanner()`，不阻塞结算界面。 |
| 放弃回主界面 / 放弃并立即重开 | `runEnd`，`abandon` / `restart` | 不弹广告。 |
| 试炼、回放、`?mode=lab`、`?mode=2d` | — | baseline 不触发平台钩子，无广告。 |

- 广告播放期间由官方事件 `SDK_GAME_PAUSE` / `SDK_GAME_START` 驱动 `host.setAdPaused(true/false)`，静音并冻结输入与模拟，不改变玩家暂停或结算状态。
- 频控由 GameMonetize SDK 负责；`reason`（`skipped` / `no_ad` / `limit` / `timeout` 等）不需要游戏处理。
- 修改广告位只需改适配器顶部 `PLACEMENTS` 常量：`runStart`、`runResult`、`abandon`、`restart`。
- 奖励广告本期未接。以后要做需先在 baseline 设计发奖逻辑与入口，再在本适配器实现 `sdk.rewardedReady()` / `sdk.showRewarded()`，且只能由玩家点击触发、仅在 `rewarded === true` 时发奖。

## 构建与验证（在 `game/` 下执行）

```powershell
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
pnpm portal:pack     # → ../releases/gamemonetize/temple-maze-gamemonetize-<version>.zip
pnpm smoke:portal    # 需要 Chrome；可用 CHROME_PATH 指定
```

打包脚本要求工作区干净，先提交再打包。

## 0.8.0 质量改进说明

- 0.8.0 起门户构建使用构建期 `__DEV_ROUTES__ = false`，不再产出 `DebugApp-*` 2D 调试场 chunk；`pack-portal` 会在 `dist` 中出现 `DebugApp` 文件时直接失败。
- 玩家界面不再显示 Lab / 2D lab 入口；`?mode=lab`、`?mode=2d` 在 GameMonetize 构建中会被忽略。
- 打包前后请以 `portal:pack` 输出的 commit 与 SHA-256 为准。

## 上传与验收

1. GameMonetize 后台确认 `gameId` 与 `game/portal.config.json` 一致。
2. 上传 `releases/gamemonetize/` 下的 ZIP（ZIP 根直接含 `index.html`）。
3. 点击后台 “Verify Game”，通过后提交发布 / 更新。
4. 在真实门户页面实测：出征前插屏、结算页插屏、广告期间静音、广告后能继续操作、广告拦截器下仍能正常游戏。

## 合并 baseline 更新

```powershell
git switch release/gamemonetize
git merge --no-ff baseline -m "Merge baseline into gamemonetize release"
cd game
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
pnpm portal:pack
pnpm smoke:portal
```

禁止在本分支修改 baseline 拥有的共享文件；平台差异只改适配器与 `game/portal.config.json`。
