# tools/qa — TIANGONG 独立验收工具

仅供 QA 使用，不修改站点源码或交付资产。输出写入 `docs/qa/`（截图、JSON 证据）与 `docs/QA.md`（报告）。

| 文件 | 作用 |
|---|---|
| `qa-run.mjs` | Playwright 浏览器验收（`playwright-core` + Chromium/SwiftShader）。套件：`desktop`（1440×900 实时 WebGL）、`mobile`（390×844）、`static`（`?live=off` 性能/降级/整页）、`reduced`（`prefers-reduced-motion`）。 |
| `qa_assets.py` | 静态交付完整性：母版/网页图尺寸与格式、meta JSON、GLB/STL（trimesh）、MP4（ffprobe/ffmpeg 音量/快启）、PDF（PyMuPDF 页数/字体/渲染）、字体覆盖（fontTools）、链接与 manifest、占位文案扫描。 |
| `analyze_shots.py` | 截图像素统计与交互差分（拖拽/复位/材质模式）、预告片抽帧。 |
| `run-all.sh` | 一键：隔离构建到 `web/dist-qa` → 4175 端口静态服务 → 套件 → 静态校验 → 像素分析（结束时自动关服务）。 |

```bash
# 基线/阶段验收（输出到 docs/qa/baseline）
QA_OUT=docs/qa/baseline tools/qa/run-all.sh all
# 终验（输出到 docs/qa/desktop、docs/qa/mobile、docs/qa/states 及报告 JSON）
QA_OUT=docs/qa tools/qa/run-all.sh all
```

注意：Vite 的 `--outDir` 相对 `web/`（根配置 `root: web`），因此隔离构建参数是 `--outDir dist-qa`（生成 `web/dist-qa`），不触碰 `web/dist`。
`qa-run.mjs` 的 DOM 审计与网络审计依赖真实资源请求；`?live=off` 只关闭晶体实时着色器，不会 stub 其他请求。
