[English](README.md) | 中文

# Spike：在 ckb-js-vm 里链上重放一局要花多少计算量？

问题：游戏的规则引擎能不能用普通的 TypeScript 写，同时仍能在链上验证？还是必须用 Rust？

一个有代表性的 Balatro 式对局引擎（`src/engine.ts`：带种子的洗牌、牌型判定、筹码 × 倍率加五种修正、9 个盲注）被打包成一个 CKB 脚本（`src/script.ts`）。脚本从 witness 里读出磁带（种子 + 操作），在 [ckb-js-vm](https://github.com/nervosnetwork/ckb-js-vm) 里重放整局，并核对声明的结果。`src/measure.ts` 用 `ckb-testtool` 构造交易，并用它自带的 WebAssembly 版 ckb-debugger 统计 cycles。

使用的 `ckb-js-vm` 二进制是 `ckb-testtool@1.0.5` 自带的那一份；它的 SHA-256 `721318de…a8c4` 与可复现构建的 `checksums.txt` 一致。

| 对局 | 操作数 | 磁带（JSON） | Cycles |
| --- | --- | --- | --- |
| 强机器人，9 个盲注 | 11–15 | 0.4–0.6 KB | 29.1–30.9 M |
| 最坏情况：每个盲注都用满 4 次出牌 + 3 次弃牌 | 63 | 2.2 KB | 46.9–47.1 M |

其中约 6.8 M 花在启动 JavaScript 虚拟机上。作为参照，一笔已公开的 One Hour One Life 重放交易约花 198 M cycles。

决定：规则引擎用 TypeScript，浏览器、无头模拟和链上验证共用一份。真正的引擎会有多得多的卡牌效果；如果它的最坏情况超过几亿 cycles，备选方案依次是：用 QuickJS 字节码代替源码、用二进制磁带代替 JSON，最后才是把引擎移植到 Rust。

```bash
npm install
npx esbuild --platform=neutral --minify --bundle --external:@ckb-js-std/bindings --target=es2022 src/script.ts --outfile=dist/script.js
npx tsx src/measure.ts dist/script.js
```
