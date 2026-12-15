# 天工 · 造物图志 / TIANGONG — ATLAS OF PROCEDURAL WORLDS

> **以代码为刻刀，以光为颜料。** — *Code as chisel. Light as pigment.*

一座由程序“长出来”的虚拟美术馆：四章 3D 作品、一套可交互 WebGL 展馆、一条生成配乐与预告片、一本印刷级图录。

> **本项目全部内容位于 `tiangong/` 目录**（`/home/george/dev/entertainment/tiangong`）：网站成品在 `web/dist/`，四章母版在 `renders/`，模型、影片、图录、文档与可复跑源码分别位于 `models/`、`video/`、`docs/`、`scenes/`、`tools/`。
没有导入任何外部模型、贴图或版权素材 —— 所有形体、材质、天空、云海、齿轮、花瓣与声音都由脚本与着色器生成。

![天工 · 造物图志](renders/crystal-hero.png)

---

## 1. 立即参观 / Open the exhibition

```bash
# 在 tiangong 目录启动最终静态站点（已在 4173 运行）
./serve.sh
# 等价于：python3 -m http.server 4173 -d web/dist --bind 127.0.0.1
# → http://127.0.0.1:4173
```

> **打开网址：<http://127.0.0.1:4173>**。若服务未启动，在本目录执行 `./serve.sh`（或 `pnpm start` / `python3 -m http.server 4173 -d web/dist --bind 127.0.0.1`）。

默认首屏是最终静帧图版（打开即开，不启动重型着色器）。在支持 WebGL2 的硬件 GPU 上，首屏右上角会出现 **「开启实时渲染 LIVE RENDER」** 开关；点击后才启动实时 SDF 光线步进（可拖拽旋转），「晶生」标本台同理。软件渲染环境（SwiftShader / llvmpipe 等）会自动禁用实时模式；地址加 `?live=1` 可强制开启，`?live=off` 可强制关闭。

> **2026-12-15 16:20 稳定性修复**：此前首屏自动启动实时着色器，在无硬件加速或弱 GPU 的浏览器中会长时间占满主线程并可能卡死/闪退；现已改为**默认静帧 + 显式开启**，并给实时模式加上分辨率上限（约 0.95 MP）、步数上限（96）、帧时间看门狗（连续慢帧自动切回静帧）、WebGL 上下文丢失回退与 18 秒点亮超时。网页版预告片同时由 84.9 MB 母版转码为 29.5 MB（母版仍保留在 `video/`），预告片与转台视频改为 `preload="none"`（点击播放/滚动到影像区才开始加载），首屏仅 20 个请求、约 1.54 MB，不再有媒体字节下载；站点总资源约 78 MB。

> 本机无 GPU，验收截图中的实时画面由无头 Chromium + SwiftShader 软件光栅化渲染（性能不代表真实 GPU）；在带独显/Apple Silicon 的机器上会流畅得多。实时模式只在访客主动开启后运行，且会自动对慢设备降级/回退；WebGL 不可用或软件渲染环境直接使用静帧图版。

## 2. 四章作品

| 卷 | 作品 | 一句话 | 建模 / 渲染 | 交付 |
|---|---|---|---|---|
| 01 | **悬星台** *THE HANGING OBSERVATORY* | 在云海之上，为星辰造一座居所。 | 程序化建筑 / 云海 / 天空 · Cycles 路径追踪 | `renders/obs-hero.png` 2400×1600 + clay/wire/normal + detail |
| 02 | **晶生** *CHRYSALIS* | 数学的褶皱里，长出一枚会发光的种子。 | GLSL 有符号距离场 · 实时 WebGL2 光线步进 · SDF→网格 | `renders/crystal-hero.png` + 通道 + `models/chrysalis.glb` / `.stl` |
| 03 | **浑天** *THE ARMILLARY* | 黄铜与齿轮，把时间折叠成一只天球。 | 程序化硬表面（7 环 · 3,660 刻度 · 185 齿 · 6 星座）· Cycles · PBR / glTF | `renders/armillary-hero.png` + `models/armillary.glb` / `.stl` + 转台 MP4 |
| 04 | **云田** *CLOUD TERRACES* | 把山脊削成等高线，让云在田埂间漫上来。 | 高度场梯田 / 飞檐楼阁 / 远山云海 · Cycles 晨光 | `renders/terraces-hero.png` + 通道 + detail |

各章还可查看：**图版检验器**（Beauty / Clay / Wire / Normal 四通道切换）、**实时标本台**（晶生）、**GLB 检视器**（浑天）、制作边注与真实渲染数据。

## 3. 不止于图：交付清单

- **展馆网站**：`web/`（Vite 6 + 原生 ESM + Three.js 0.170）→ 构建产物 `web/dist/`（离线可跑，无外部请求）。
- **主视觉母版**：`renders/{obs,crystal,armillary,terraces}-hero.png`（2400×1600）+ 通道图（1440×960）+ 细节图（`obs-detail` / `crystal-detail` / `armillary-detail` / `armillary-mech-detail` / `terraces-detail`）+ `*-meta.json`。四章合计 **1,757,773 三角面**，主视觉渲染/抓帧合计约 **28 分 37 秒**。
- **3D 模型**：`models/armillary.glb`（8.6 MB · 307 节点 · 294,360 tris + 18 个 `M_*` PBR 材质）、`models/chrysalis.glb`（6.4 MB · 370,928 tris · 水密）、对应 `.stl`，以及 `chrysalis.obj`。GLB 均已在 Three.js `GLTFLoader` 中实测加载。
- **动态影像**：`video/armillary-turntable.mp4`（360° 转台，720×720 · 48 帧 · 2.0s 无缝循环）、`video/tiangong-trailer.mp4`（54.0s · 1920×1080 · 24 fps · 1296 帧 · H.264+AAC 母版 84.9 MB；站内 `web/public/assets/video/tiangong-trailer.mp4` 为 29.5 MB 同名转码版，含 100% 程序合成配乐，−15.5 LUFS / −2.3 dBTP）、海报；音频说明见 `docs/AUDIO.md`。
- **印刷图录**：`docs/TIANGONG-Atlas.pdf`（A4 · 20 页 · 11.63 MB；站内终章亦可下载）+ `docs/catalogue/` 源码、逐页预览与 QA 记录。
- **社交物料**：`docs/social/`（2560×1440 壁纸 ×4、1200×630 OG 卡 `og-1200x630.jpg`；OG 已接入站点 `og:image`）。
- **总览联系表**：`renders/contact-sheet.jpg`（四章主视觉 2×2 总览）。
- **技术文档**：`docs/PIPELINE.md`（技术图录 + 完整数据表）、`docs/QA.md`（独立验收）、`docs/BRIEF.md`（美术与资产规范）、`docs/AUDIO.md`（配乐设计）、`web/README.md`、各章 `scenes/*/README.md`。
- **可复跑源码**：`scenes/`（Blender / SDF / 网格化）、`web/src/`（站点与着色器）、`tools/`（后期、抓帧、字体、预告片、图录、验收）、`video/` 与 `docs/` 生成脚本。

## 4. 技术亮点速览

- **实时 SDF 雕塑**：5 层 53 片花瓣 + 熔金种子 + 轨道珠 + 黑曜石镜面水池；单 pass WebGL2 光线步进，含薄膜虹彩、镜面地板二次 SDF 反射追踪、SDF 软阴影与环境光遮蔽；支持种子随机化、4 材质模式、3 配色、拖拽轨道与自适应分辨率（实时模式需访客手动开启，带看门狗回退）。
- **SDF → 实体网格**：同一 SDF 以 C++ 在 `280³` 网格上求值 → marching cubes → Taubin 平滑 → 370,928 三角水密网格（GLB/STL/OBJ）；并用 Blender Cycles 对真实网格渲染线框通道，证明实时形体与打印网格一致。
- **程序化建筑与机械**：拱券/柱廊/穹顶/望远镜/桥梁/瀑布/云海；浑天仪七环、3,660 刻度、十二宫徽章、真实星座坐标、185 齿啮合齿轮组与擒纵机构，全部由 Blender Python 生成。
- **路径追踪**：Cycles CPU + AgX + OpenImageDenoise + 自适应采样；程序化 PBR 材质、Nishita 天空、体积雾、自发光窗/灯、镜面反射地板、真实网格景深与金属/宝石着色。
- **Web 工程**：艺术图录式排版（Noto Serif SC / Cormorant / IBM Plex Mono 子集化）、预加载、滚动揭示、通道交叉淡入、灯箱、移动端菜单、`prefers-reduced-motion`、Skip link、键盘可达、资产清单水合与缺省降级、无外部请求。
- **生成配乐**：NumPy/SciPy 合成的 D 调氛围电影配乐（弦乐垫、钢琴、玻璃钟音、框鼓、齿轮滴答、卷积混响与总线限幅），与 1080p 预告片逐帧对齐。

## 5. 复现

```bash
# 环境依赖已就绪：Blender 4.3.2（.tools/）、Chromium、Node 24、Python venv（.venv）、静态 ffmpeg
pnpm install                      # 如 node_modules 不存在
pnpm build                        # 站点 → web/dist
.venv/bin/python tools/build_fonts.py   # 文案冻结后重建字体子集
.venv/bin/python tools/collect_meta.py  # 汇总章节 meta → web/public/assets/data/

# 复跑章节（示例）
./tools/blender.sh -b --factory-startup -P scenes/observatory/build_scene.py
./tools/blender.sh -b --factory-startup -P scenes/armillary/build_scene.py
./tools/blender.sh -b --factory-startup -P scenes/terraces/build_scene.py
node tools/crystal_shot.mjs --out renders/raw/crystal-hero-raw.png --w 2640 --h 1760 --steps 128
.venv/bin/python tools/crystal_finish.py
.venv/bin/python scenes/crystal/build_mesh.py 280 0.010
./tools/blender.sh -b --factory-startup -P scenes/crystal/render_wire.py

# 验收
tools/chromium_env.sh node web/tests/shots.mjs
```

详细命令见 `docs/PIPELINE.md`、`scenes/crystal/README.md`、`web/README.md`、`tools/trailer/` 与 `docs/catalogue/README.md`。

## 6. 验收与已知限制

- 独立 QA 报告：`docs/QA.md` — **结论：PASS（无 P0/P1 遗留）**；静态校验 190 通过 / 0 失败，桌面 + 移动实时首屏、降级/减少动效、GLB/MP4/PDF、字体与下载链接逐项核验，证据见 `docs/qa/`。
- **环境**：无 GPU，实时渲染性能受 SwiftShader 限制；静态图均为真实路径追踪/光线步进输出，非贴图拼贴。
- **SDF 网格**：`chrysalis.glb/stl` 是同一 SDF 加厚 +0.010 的打印版，细小花丝与实时版略有差异；线框通道由真实网格渲染，轮廓一致。
- **站点**：本项目交付为本地静态构建（`http://127.0.0.1:4173`），未部署公网；`web/dist` 可整体拷走离线运行。
- **版权**：模型、着色器、字体子集（OFL 字体）、配乐与图录均为本项目生成；未使用第三方图片/模型/音频素材。

## 7. 制作

- 概念、美术方向、程序化建模、着色器、灯光、渲染、Web 工程、预告片、图录与验收：**DeepSeek Harness Agent Team**（Lead + observatory / armillary / terraces / web / trailer / catalogue / qa）。
- 工具：Blender 4.3.2 · Cycles · OIDN · AgX · GLSL ES 3.0 / WebGL2 · Three.js · Vite · Playwright · NumPy/SciPy · Pillow · scikit-image · trimesh · ffmpeg。
- 字体：Noto Serif SC、Cormorant Garamond、IBM Plex Mono（SIL Open Font License）。

> 机器不创造想象，它只是把想象变成可以看见的东西。
> *Machines do not invent imagination; they make it visible.*
