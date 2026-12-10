[English](README.md) | 中文

# 余烬规则引擎

把 [docs/RULES.zh-CN.md](../docs/RULES.zh-CN.md) 实现为确定性的 Rust 库：`no_std` + `alloc`，只用整数，不读时钟，没有外部随机数。同一盘磁带在浏览器（WebAssembly）、模拟器（原生）和链上（CKB-VM 中的 RISC-V）得到完全相同的结果。

| Crate | 内容 |
| --- | --- |
| `crates/embers-core` | 引擎本体：牌与牌型判定、对局状态机、随机流、磁带编码与重放 |
| `crates/embers-sim` | 无界面批量模拟，用简单机器人调平衡 |

计划中：`embers-wasm`（给游戏用的绑定）和链上验证脚本。

```bash
cargo test -p embers-core
```

```bash
cargo build -p embers-core --release --target riscv64imac-unknown-none-elf
```

```bash
cargo build -p embers-core --release --target wasm32-unknown-unknown
```

```bash
cargo run -p embers-sim --release -- 1000
```

## 平衡（规则 v0.3，每行 2,000 局）

合格机器人：出最好的牌、牌差时弃牌、缺口大时燃烧，并且会在拍卖行买借页。

| 机器人 | 账本卡 | 通关率 |
| --- | --- | --- |
| 合格 | 无 | 52.0% |
| 合格 | L1 L2 L3 | 77.6% |
| 合格 | L4 L5 L6 | 79.8% |
| 贪心（不燃烧、不逛拍卖行） | 无 | 0.0% |

目标（规则第 15 节）：不带账本卡 40–60%，带 3 张提升 15–25 个百分点。单卡效果、每场的死亡率和勉强过关率，以及这些机器人的局限，见规则第 15 节；`SINGLE=1 cargo run -p embers-sim --release -- 2000` 会输出单卡表。

过程：规则 v0.2 下贪心机器人通关率只有 1.3%，但只要机器人会逛拍卖行或带账本卡，就接近 99%。之后改了七轮，改动清单见规则第 17 节。
