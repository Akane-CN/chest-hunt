[English](README.md) | 中文

# 美术：像素即代码

每一张精灵图都由代码绘制，颜色锁定在《余烬账本》GDD 的 12 色色板（[palette.json](palette.json)）：像素级精确的图元、不做抗锯齿，渐变用 4×4 Bayer 抖动，1 像素描边，外加手写的 5×7 像素字体。图可以随时重新生成，在 git 里审阅，一行一行地修改。

| 文件 | 内容 |
| --- | --- |
| `tools/raster.ts` | 索引色画布、图元、字体、PNG 导出 |
| `tools/assets.ts` | 印记、扑克牌、牌背、一张账本卡及其 64×64 插画、灯塔执事、煤烟之都背景、面板与按钮 |
| `tools/style-sample.ts` | 把风格样张渲染到 `out/` |

```bash
npx tsx art/tools/style-sample.ts
```

风格样张：[out/scene-mock@3x.png](out/scene-mock@3x.png)（640×360 的战斗画面，即 GDD 的基础画布，放大 3 倍）和 [out/asset-sheet@2x.png](out/asset-sheet@2x.png)。

这里不画的：中文文字（游戏里用 OFL 许可的像素字体），以及动态效果（光晕、烟雾、CRT、屏幕震动），这些由 PixiJS 的 Shader 和粒子实现。
