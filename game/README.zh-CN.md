[English](README.md) | 中文

# 余烬 · 游戏客户端

可以玩的游戏本体：菜单用 React，牌桌用 PixiJS，动画用 GSAP，音效用 Howler。这里没有规则：每个操作都交给编译成 WebAssembly 的 Rust 引擎（`engine/crates/embers-wasm`），牌桌只负责播放引擎返回的事件。同一个引擎编译成 RISC-V 用于链上验证。

## 运行

```bash
(cd ../engine && cargo build -p embers-wasm --release --target wasm32-unknown-unknown)
npm install
npm run dev
```

`npm run dev` 和 `npm run build` 会先把引擎构建产物和美术图集复制到 `public/`（`scripts/sync-assets.mjs`）。`npm test` 通过 WebAssembly 接口完整打几局，并检查每盘磁带都能验证通过。`npm run sfx` 重新生成音效（用代码合成）。

## 内容

- 标题、黑色账本（最多选 3 张账本卡；本局委托在这里声明）、讨债牌桌、午夜拍卖、结算页、玩法说明、原理与链上、磁带记录（回放并验证任意磁带）、设置。中英双语。
- 讨债时的快捷键：1–8 选牌（按显示顺序），Enter 出牌，D 弃牌，S 燃烧，Esc 取消选择。
- 手牌按点数排序显示；黄铜议员那一场保持抽牌顺序，因为他的规则会弃掉最右边的牌。
- 存档在本设备的 IndexedDB 中：收藏（代替链上卡牌代币余额）、进行中的对局（存为磁带，读档时重放恢复），以及最多 40 盘已完成的磁带。

## 尚未接通

这一版离线运行。对局种子是随机的，而不是来自区块哈希和对局 Cell；收藏存在设备上而不是链上；委托奖励在本地验证磁带后发放。设置里的"拥有全部账本卡"只用于测试。

## 目录

| 路径 | 内容 |
| --- | --- |
| `src/engine.ts` | WebAssembly 封装（C ABI，输出 JSON，操作用磁带编码） |
| `src/game.ts` | 对局控制：执行、动画、存档、回放、委托发放 |
| `src/pixi/board.ts` | 讨债牌桌及其事件动画 |
| `src/ui/` | React 界面与浮层；`Auction.tsx` 是午夜拍卖 |
| `src/content.ts`、`src/i18n.ts` | 双语名称与文字 |
| `public/fonts/fusion-pixel-12/` | [缝合像素字体](https://github.com/TakWolf/fusion-pixel-font) 12px，SIL Open Font License 1.1（`OFL.txt`） |
