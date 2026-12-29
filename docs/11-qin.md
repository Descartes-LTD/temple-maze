# 11 · P5 秦陵美术与音频

在[本地庇护所](http://127.0.0.1:5173/)选择秦陵，点开始出征。普通、困难、挑战均使用本套表现。声音默认开启，设置页或暂停菜单可切换，当前浏览器会记住选择。试炼庭和调试场保留原有布景。

![秦陵普通模式](../game/docs/p5-qin.png)

[中文选关](../game/docs/p5-hub.png) · [最后疯狂](../game/docs/p5-pursuit.png) · [横屏出口](../game/docs/p5-gate.png) · [资产与来源清单](p5/assets.json)

## 画面、可读性与声音

- 青砖与暖色铺地分隔墙体和通路，朱漆柱、斗拱、筒瓦、铜灯和符牌标出墓道。侧墙按镜头位置降低，隐藏墙在持钥匙时显示玉印。墙体高度只影响显示，逻辑视线仍用原始地图。
- 探险家通过身体、手臂、靴子和短锤的独立转轴表现移动、转身、使用、挥锤、替身和胜利。红色兵俑、粉色纸人、蓝色灯灵、橙色镇墓兽保留原追踪职责。石化改为石色，虚化呈半透明，混乱时有环绕碎光。
- 方孔金币、三档宝石、六种补给模型、古玉佩、祭坛和出口门各有独立轮廓。最后疯狂时缩短横幅，出口带光柱与小地图脉冲。点地图或按 Tab、M 仍会半透明放大，游戏继续。
- Web Audio 合成风声和拨弦旋律，追踪叠加鼓点，最后疯狂加快节拍。八格内移动的守卫有独立音高和相对玩家位置的空间音。附近钥匙、拾取、使用道具、石化、击碎、复生、替身和开门有提示。出征或继续时启动声音，暂停、切后台、退回庇护所时停止。音频不可用时可静音游玩。
- 规则保持 0.8，沿用 P4 的五张布局、挑战计分、存档和输入回放。声音开关单独存入 `temple-maze.audio`，不会修改出征记录。

## 资源与授权

[模型](../game/src/render/procedural/qin.ts)、[角色](../game/src/render/procedural/actors.ts)、[纹理](../game/src/render/procedural/material.ts)、[泛光](../game/src/render/procedural/bloom.ts)、[音频](../game/src/render/procedural/audio.ts)和选关剪影均由项目代码生成。几何体以米为单位，使用顶点色合批。首进秦陵生成专属模型、材质与两张 512×512 纹理，构建包无需传输位图或录音。四分之一宽高的亮部采样仅处理 3D 场景，地图和文字独立绘制。

标题字体来自 [Google Fonts 的 Noto Serif SC](https://fonts.google.com/noto/specimen/Noto+Serif+SC)，字重 700，采用 [SIL OFL 1.1](../game/public/fonts/OFL.txt)。按中英文文案和可打印 ASCII 字符生成 [WOFF2 子集](../game/public/fonts/temple-serif.woff2)，正文使用设备字体。没有把功能文案画进模型或纹理。复建字体时在 `game/` 下使用安装了 fonttools、brotli 的 Python 和 curl 执行 `python scripts/font-subset.py`。仅离线制作步骤需联网获取字体，游戏运行无需访问字体服务。

后续主题可沿用 [几何原语](../game/src/render/procedural/geometry.ts)、[表现事件](../game/src/render/procedural/signals.ts)、[资源注册](../game/src/render/assets.ts)和[目录导出](../game/src/render/procedural/catalog.ts)。当前场景仅接入秦陵专属分支。新增主题时需补充场景选择、色板、模型、材质和音频，并沿用同一输入回放验收。

## 浏览器验收

| 项目 | 本次结果 |
|---|---|
| 正式秦陵普通模式，种子 2 | 从 P4 输入重建追击及门前检查点，浏览器通关，三星金边 |
| 本机无头 Chrome，1280×720 | 运行采样 60 FPS，30 次绘制，55,522 个三角面，含泛光 |
| 探险家和守卫 | 主角含双臂双靴 744 面，短锤另计 76 面，单守卫 160–308 面 |
| 生产包 | 全部构建文件分别 gzip 后合计约 349 KiB，含其他关卡与调试入口 |
| 帧率降级 | 模拟连续两次低于 35 FPS，关闭泛光和接触阴影，减少粒子，降低绘图分辨率。相机与 CSS 布局保持原尺寸 |
| 中英文和音频 | 约 40% 文字拉长检查、声音输出采样、守卫空间音节点、失焦暂停及恢复、静音持久化均通过 |

以上是浏览器抽样。恢复后未满一个采样周期的暂停面板可能显示 0 FPS，模拟低帧率的数值也不计入实际帧率。手机真机持续帧率、发热和耳机听感仍需人工验证。其余四个主题与试炼庭最终美术按 P6 规划处理。

在 `game/` 下执行 `pnpm test`、`pnpm whitebox:check`、`pnpm build`。构建会校验资产许可、命名、几何、纹理、字体、清单一致性和包体预算。修改资源后用 `pnpm art:export` 更新清单。开发服务运行时用 `pnpm smoke:qin` 验证画面和声音，PowerShell 设置 `$env:ART_SHOTS="1"` 可同步更新入场、追逐和出口截图。另有 `smoke:campaign`、`smoke:training`、`smoke:3d`、`smoke:ui` 四组回归。
