English | [中文](README.zh-CN.md)

# Art: pixel art as code

Every sprite is drawn by code, locked to the 12-colour palette of the *Cinder Ledger* GDD ([palette.json](palette.json)): pixel-exact primitives with no anti-aliasing, 4×4 Bayer dithering for gradients, 1-pixel outlines and a hand-authored 5×7 font. Sprites can be regenerated, reviewed in git and changed one line at a time.

| File | What |
| --- | --- |
| `tools/raster.ts` | Indexed-colour canvas, primitives, font, PNG export |
| `tools/assets.ts` | Suits, playing cards, card back, a Ledger card and its 64×64 art, the Lighthouse Deacon, the City of Soot background, panels and buttons |
| `tools/style-sample.ts` | Renders the style sample into `out/` |

```bash
npx tsx art/tools/style-sample.ts
```

Style sample: [out/scene-mock@3x.png](out/scene-mock@3x.png) (a 640×360 battle screen, the GDD base canvas, at 3×) and [out/asset-sheet@2x.png](out/asset-sheet@2x.png).

Not drawn here: Chinese text, which will use an OFL-licensed pixel font in the game, and motion (glow, smoke, CRT, screen shake), which comes from PixiJS shaders and particles.
