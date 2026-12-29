# 02 · H5 全 3D 吃豆人参考调研

> 调研目的：确认"用 H5 技术做 3D 吃豆人"是否已有先例、能借鉴什么、有哪些坑。  
> 调研方式：GitHub 仓库搜索（关键词 `pacman 3d threejs`、`pacman three.js`、`pacman webgl` 等）+ 项目 README / demo 页 + 官方产品页。

## 一、结论

1. **官方没有推出 H5/WebGL 形式的 3D 吃豆人正作**。官方 3D 作品集中在主机/PC/云游戏；其中 PAC-MAN Mega Tunnel Battle 虽能在 Chrome 浏览器里玩，但那是 Stadia 云串流，不是 H5 实现。
2. **开源与个人项目不少，但以练手/课程作业为主**，星数普遍不高，规则完整度和美术完成度参差不齐，没有形成"标准参考实现"。
3. 已有的 H5 3D 项目大多只是把原版迷宫简单 3D 化（灰盒/低模），**把 Temple Run 式美术氛围与完整神殿主题做出来的很少**——这正是本项目的差异化空间。
4. 真正的成本大头是**美术与关卡内容**，不是渲染代码；技术路线应围绕"可复用的主题 Kit + 共享角色骨架"来组织。

## 二、开源 H5 / 3D 项目速查

| 项目 | 技术栈 / 亮点 | 许可证（以仓库当前为准） | 可借鉴点 |
|---|---|---|---|
| [butchler/Pacman-3D](https://github.com/butchler/Pacman-3D) | Three.js，2015 年老项目；`W/S` 前进后退、`A/D` 转向，追尾镜头；吃完重开并加速（[在线试玩](https://butchler.github.io/Pacman-3D/)） | 未标注 | 追尾镜头、转向操控、循环加难 |
| [Aftermoon-dev/3D-Pacman](https://github.com/Aftermoon-dev/3D-Pacman) | Three.js + cannon.js；大学计算机图形学课程项目，附[开发博文](https://blog.aftermoon.dev/3D-Pacman/) | MIT | 3D 场景搭建、课程级完整工程；也说明物理引擎并非必要 |
| [llumiiss/IAM1](https://github.com/llumiiss/IAM1) | 原生 JS + Three.js；网格幽灵 AI、传送门、离线一键启动 | 未标注 | 轻量单页实现、AI 与迷宫数据结构 |
| [hankwu61/MazeRunner](https://github.com/hankwu61/MazeRunner) | JS；沙漠遗迹风格，3D 骨骼动画、程序化迷宫、幽灵 AI、实时合成音效 | MIT | 风格化 3D 改造、程序化关卡、音效合成 |
| [Chimthuwu/Pacman3D](https://github.com/Chimthuwu/Pacman3D) | React + TypeScript + Three.js；synthwave 霓虹、bloom、五种幽灵性格 | MIT | 霓虹/后处理视觉、幽灵性格扩展 |
| [Dheeraj-Studio/TedX-nextjs-Pacman](https://github.com/Dheeraj-Studio/TedX-nextjs-Pacman) | Next.js + React + Three.js；适配桌面与移动端控制（[Demo](https://ted-x-nextjs-pacman.vercel.app)） | 未标注 | 移动端 H5 适配、HUD、响应式 |
| [mangobanaani/pacman3D](https://github.com/mangobanaani/pacman3D) | React + Three.js + TypeScript + Vite；2026 年新项目 | GPL-3.0 | 现代工程化脚手架 |
| [javiermruelas/PACMAN-3D](https://github.com/javiermruelas/PACMAN-3D) | Angular + Three.js | Unlicense | Angular 技术栈参考 |
| [mehighlow3/PacMania](https://github.com/mehighlow3/PacMania-A-3D-WebGL-Pac-Man-Implementation) | 原生 WebGL + GLSL，手写矩阵与着色器，无 Three.js | MIT | 想脱离引擎、练底层渲染时看 |
| [FerreirAndree/ICG-3D_Pacman](https://github.com/FerreirAndree/ICG-3D_Pacman) | Three.js，第一人称视角吃豆人（[Demo](https://ferreirandree.github.io/ICG-3D_Pacman/)） | 未标注 | 第一人称/沉浸式镜头的问题与可能性 |
| [charliegerard/webxr-pacman](https://github.com/charliegerard/webxr-pacman) | Three.js + WebXR，AR 原型（[Demo](https://webxr-pacman.netlify.app)） | GPL-3.0 | 浏览器 AR 方向 |
| 早期/零散项目 | [HypnosNova/WebGL_Pacman](https://github.com/HypnosNova/WebGL_Pacman)、[diogofferreira/pacman-3d](https://github.com/diogofferreira/pacman-3d)、[jeromeetienne/threex.pacman](https://github.com/jeromeetienne/threex.pacman) | 各异 | 早期 Three.js 写法与角色模型思路，API 较旧 |
| 在线演示合集 | [Three.js Demos — Pac-Man 3D](https://threejsdemos.com/demos/games/pacman) | — | 快速看 3D 迷宫效果 |

> 使用提醒：借鉴结构、镜头与美术思路为主，不要直接照搬规则逻辑（完成度参差）。MIT/Unlicense 相对宽松；GPL-3.0 有传染性，分发前评估；未标注许可证的仓库默认保留所有权利，不能直接复制代码。

## 三、官方/商业 3D 吃豆人（美术与镜头参考）

- [PAC-MAN Championship Edition 2](https://pacman.com/en/games/pce2.php)：官方称"eye-popping 3D graphics"、"Gameplay evolves into 3D yet keeps the same maze chase"，是**3D 视觉 + 经典追逐规则**的最佳官方参考
- [PAC-MAN Mega Tunnel Battle](https://pacman.com/en/games/megatunnelbattle.php)：2020 年 Stadia 云游戏，64 人、互联迷宫、3D 场景、观战互动；可用 Chrome 玩，但属云串流而非 H5
- **Pac-Mania（1987 街机）**：等距 2.5D 的经典，适合参考"3D 化后仍保持可读性"的镜头方案
- **PAC-MAN World Re-Pac（2022）**：纯 3D 平台动作，不是迷宫追逐，但角色与镜头可参考

## 四、规则与 AI 参考

- [The Pac-Man Dossier](https://cs.au.dk/~ocaprani/GameAI/PacMan/The%20Pac-Man%20Dossier.pdf)：街机原版机制最完整的整理（迷宫、四鬼目标格、scatter/chase 时间表、能量豆时长表、水果表、连吃计分）
- [Red Blob Games — A* 寻路介绍](https://www.redblobgames.com/pathfinding/a-star/introduction.html)：3D 化/程序化迷宫时的通用寻路参考
- [Jamis Buck — Maze Algorithms](https://weblog.jamisbuck.org/mazes/)：程序化迷宫生成
- 原版幽灵不用 A*，而是在每个路口按目标格与曼哈顿距离选方向；做原味复刻时应保留这套"目标格 + 路口决策"，而不是直接 A*

## 五、技术选型对比

| 方案 | 适用场景 |
|---|---|
| **Vite + TypeScript + Three.js** | 自定义程度高、体积小、资料最多，适合自己定规则的项目（推荐） |
| React Three Fiber + drei | 团队熟悉 React、需要快速做 UI 与场景 |
| Babylon.js | 需要内置物理、GUI、WebXR 时省事 |
| PlayCanvas | 想用可视化编辑器、移动端性能优先 |
| Cocos Creator 3.x / LayaAir 3 | 目标是国内 H5 或微信小游戏，需要引擎导出小游戏包 |
| Unity WebGL / 团结引擎 | 团队已有 Unity 资产，但包体大、首屏加载慢 |

## 六、关键经验

1. **逻辑与渲染分离**：规则引擎写成纯 TS 模块，Three.js 只负责画状态；可以开 2D 调试视图、回放和单元测试
2. **不要引入物理引擎**：经典吃豆人是格子移动 + 受控转弯，不是自由刚体，物理引擎反而增加贴合难度
3. **镜头是最大体验风险**：追尾镜头沉浸感强但会被墙遮挡、易迷路；需要高机位、自动转向、遮挡淡化、小地图/方向指示、俯瞰切换
4. **性能**：金币用 `InstancedMesh`、墙体合并几何、纹理压缩 KTX2、限制 DPR、后处理可降级、资源按关卡懒加载
5. **美术是内容瓶颈**：5 套主题最好用"共享骨架 + 主题 Kit 换皮"的方式组织，不要 5 关同时开工
6. **版权**：参考玩法机制没问题，但不要使用 Pac-Man 名称、角色形象、标志性音效与官方迷宫美术；正式上线前做商标检索

## 七、这些调研如何落到本项目

- 结论已吸收进 [03 · 核心玩法与机制](03-game-design-skeleton.md)：
  - 采用 Three.js + Vite + TS；不引入物理引擎
  - 手动四向移动；道具射程按玩家当前镜头可见范围（B 方案）；镜头采用固定朝向高位斜俯视跟随（不随角色转向旋转、无玩法缩放/切镜），挑战模式强制 16:9 画面框
  - 5 套主题 Kit、探索家 1 套骨架、四类守护者共享骨架并逐关换皮
  - 风格化写实低多边形，暖火把光 + 冷环境光，bloom/体积光/粒子塑造成本可控的质感
- 原版规则底稿见 [01 · 吃豆人 FC 版规则梳理](01-pacman-fc-rules.md)
