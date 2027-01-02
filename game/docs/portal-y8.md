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

## 广告位（按 Y8 官方 Ad Placement Guidelines 调整）

Y8 规定：单人游戏的插屏必须由玩家点击按钮（Play / Next / Retry / Continue）触发，**在失败、通关或结算时自动弹广告是不允许的**（官方原文："Automatic interstitial ads without a button click are not allowed, even when a player dies, completes a level, or finishes a race"）。因此结算页自动广告已关闭；结算后点击 Retry / Play / 再次出征时才走 `runStart` 的点击闸门。

| 断点 | 基线钩子 | Y8 调用 |
|---|---|---|
| 首次开始出征前（点击「开始出征」） | `runStart` | `showAd({ type: "start", name: "run-start", beforeAd, afterAd, adBreakDone })`，等广告结束或超时后进入倒计时 |
| 后续每次开始出征前（点击 Retry / 再次出征） | `runStart` | `showAd({ type: "next", name: "run-next", ... })` |
| 结算页（通关/失败） | `runEnd`，`reason: "result"` | **不弹**（自动断点，Y8 规则不允许） |
| 放弃回主界面 / 放弃并立即重开 | `runEnd`，`abandon` / `restart` | 不弹广告 |
| 试炼、回放、`?mode=lab`、`?mode=2d` | — | baseline 不触发平台钩子，无广告 |

- `runStart` 在点击事件调用栈内同步调用 `showAd`，满足“由玩家点击按钮触发”；`showAd` 在广告真正开始时才通过 `beforeAd` 静音冻结，在 `afterAd` 恢复（官方要求：暂停放在回调里，不要提前暂停，因为被频控/无填充的 break 不会调用回调）。
- 频控由 Y8 SDK 负责（默认约每 180 秒一次）；未开始广告的 break 只在 `adBreakDone` 回调后放行，脚本被拦截或 1500ms 无回调时也会放行出征。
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

## 0.8.0 质量改进说明

- 0.8.0 起门户构建使用构建期 `__DEV_ROUTES__ = false`，不再产出 `DebugApp-*` 2D 调试场 chunk；`pack-portal` 会在 `dist` 中出现 `DebugApp` 文件时直接失败。
- 玩家界面不再显示 Lab / 2D lab 入口；`?mode=lab`、`?mode=2d` 在 Y8 构建中会被忽略。
- 打包前后请以 `portal:pack` 输出的 commit 与 SHA-256 为准。

## 上传与验收

1. 在 Y8 开发者后台确认 `appId` 与 `gameId` 与 `game/portal.config.json` 一致。
2. 上传 `releases/y8/` 下的 ZIP（ZIP 根直接含 `index.html`）。
3. 在 Y8 后台用预览/验证流程确认 SDK 接入正确，再提交发布 / 更新。
4. 在真实 Y8 页面实测：首次出征 `start` 广告、后续出征（点击 Retry/再次出征）`next` 广告、结算页不自动弹广告、广告期间静音、广告后能继续操作、广告拦截器下仍能正常游戏。

## Y8 提交要求与素材（2026-12-31 核对官方文档）

- 官方依据：https://docs.y8.com/studio/media/ 、/studio/game-requirements/ 、/sdk/ad-placement-guidelines/ 、/sdk/advertising/ 。提交审核前每个图片槽位至少 1 张图，并至少有 1 个 gameplay 视频；每次更新都重新审核；媒体槽位批准后 7 天内不能换。
- 图片槽位：Standard 760×570（4:3，≤2MB，≤6 张）；Widescreen 1280×720（16:9，≤5MB，≤6 张）；Landscape Promo 1920×1080（≤5MB，≤3 张）；Portrait Promo 1080×1920（≤5MB，≤3 张）；Game Card Promo 760×570（4:3，≤2MB，≤3 张）。JPG/PNG 尺寸必须精确，不能黑边/拉伸。
- 视频：16:9 至少 1280×720、至少 15 秒、MP4/MOV ≤50MB，前 20 秒为预览，必须一镜到底真实玩法；可选 4:3 clip 恰好 960×720（否则 Y8 会从 16:9 中间裁切，会裁掉两侧 HUD）。
- 单人游戏插屏必须由玩家点击按钮触发；结算/失败自动插屏不允许，因此 `runResult` 关闭。暂停放在 `beforeAd`、恢复放在 `afterAd`。
- 门户构建已隐藏并禁用 `?mode=lab` / `?mode=2d` 开发入口（baseline `632f0f2`）。
- 已生成并核验的媒体文件在本机 `releases/y8/media/`（截图、Promo、16:9 与 4:3 视频），表单英文文案与提交流程见本机 `releases/y8/submission-pack.md`。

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
