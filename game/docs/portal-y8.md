# Y8 门户分支

| 项目 | 内容 |
|---|---|
| 分支 | `release/y8`（基于 baseline，仅做加法） |
| 平台 | Y8，SDK `https://cdn.y8.com/minimal-sdk/2-0/y8.min.js`（SDK 2.0） |
| App ID | `6b35d351c175e279d77cdd71`（见 `game/portal.config.json`） |
| Game ID | `318669`（见 `game/portal.config.json`） |
| 适配器 | `game/src/platform/adapters/y8/index.ts` |

## 接入方式

- `init` 动态加载 `y8.min.js`，监听 `y8sdk.ready`（已加载时用 `y8.emitReadyEvent()` 触发），随后调用 `y8.sdk().init({ appId, autoLogin: false }, { gameId, preloadAdBreaks: "auto" })`。
- `autoLogin: false`：本游戏不使用 Y8 账号/排行榜/成就，避免登录跳转或页面重载。若以后接排行榜/账号，需要重新评估 `autoLogin` 与重载恢复。
- SDK 脚本被拦截、超时或初始化失败时不阻塞启动，只是没有广告。
- 奖励广告本期未接；如需接入，先按 [docs/15](../../docs/15-portal-release.md) 在 baseline 设计发奖逻辑与入口，再在本适配器实现 `beforeReward` / `adViewed` / `adDismissed` 与 `type: "reward"`。

## 广告位（已确认）

| 断点 | 基线钩子 | Y8 调用 |
|---|---|---|
| 首次开始出征前 | `runStart` | `showAd({ type: "start", name: "run-start", beforeAd, afterAd, adBreakDone })`，等广告结束或超时后进入倒计时 |
| 后续每次开始出征前 | `runStart` | `showAd({ type: "next", name: "run-next", ... })` |
| 结算页（通关/失败） | `runEnd`，`reason: "result"` | `showAd({ type: "next", name: "run-result", ... })`，不阻塞结算界面 |
| 放弃回主界面 / 放弃并立即重开 | `runEnd`，`abandon` / `restart` | 不弹广告 |
| 试炼、回放、`?mode=lab`、`?mode=2d` | — | baseline 不触发平台钩子，无广告 |

- `beforeAd` 调 `host.setAdPaused(true)`（静音、冻结输入与模拟），`afterAd` 调 `host.setAdPaused(false)`，不改变玩家暂停/结算状态。
- 1500ms 内广告未开始则直接放行出征；之后才开始的广告仍通过 `beforeAd`/`afterAd` 正常暂停恢复，不会卡住；60s 兜底防止异常广告永久冻结。
- `adBreakDone` 的 `breakStatus`（`viewed` / `dismissed` / `notReady` / `timeout` / `error` / `noAdPreloaded` / `frequencyCapped` 等）只记日志，不抛错、不阻塞游戏。
- 修改广告位只需改适配器顶部 `PLACEMENTS` 常量：`runStart`、`runResult`、`abandon`、`restart`；`runStart` 的 `start`/`next` 类型在 `runStart()` 中按会话首次出征区分。

## 构建与验证（在 `game/` 下执行）

```powershell
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
pnpm portal:pack     # → ../releases/y8/temple-maze-y8-<version>.zip
pnpm smoke:portal    # 需要 Chrome；可用 CHROME_PATH 指定
```

打包脚本要求工作区干净，先提交再打包。`portal-smoke` 使用仓库内置的 Y8 mock SDK，会校验脚本请求、`init` 使用的 `appId`、出征前的 `showAd` 以及 SDK 被拦截时的降级启动。

## 上传与验收

1. 在 Y8 开发者后台确认 `appId` 与 `gameId` 与 `game/portal.config.json` 一致。
2. 上传 `releases/y8/` 下的 ZIP（ZIP 根直接含 `index.html`）。
3. 在 Y8 后台用预览/验证流程确认 SDK 接入正确，再提交发布 / 更新。
4. 在真实 Y8 页面实测：首次出征 `start` 广告、后续出征 `next` 广告、结算页 `next` 广告、广告期间静音、广告后能继续操作、广告拦截器下仍能正常游戏。

## 合并 baseline 更新

```powershell
git switch release/y8
git merge --no-ff baseline -m "Merge baseline into y8 release"
cd game
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
pnpm portal:pack
pnpm smoke:portal
```

禁止在本分支修改 baseline 拥有的共享文件；平台差异只改适配器与 `game/portal.config.json`。
