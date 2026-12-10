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

## 第一批平衡数据（规则 v0.2，每行 1,000 局）

| 机器人 | 账本卡 | 通关率 | 平均通过场数 | 平均操作数 |
| --- | --- | --- | --- | --- |
| 贪心 | 无 | 1.3% | 7.10 | 56 |
| 贪心 | L1 L2 L3 | 71.0% | 8.64 | 58 |
| 贪心 | L4 L5 L6 | 99.9% | 9.00 | 52 |
| 贪心 + 燃烧 | 无 | 0.0% | 6.47 | 70 |
| 贪心 + 燃烧 | L1 L2 L3 | 100.0% | 9.00 | 75 |
| 贪心 + 燃烧 + 购物 | 无 | 98.6% | 8.98 | 53 |
| 贪心 + 燃烧 + 购物 | L4 L5 L6 | 100.0% | 9.00 | 46 |

离 RULES 第 15 节的目标（不带账本卡 35–55%，带 3 张提升 15–25 个百分点）还很远：账本卡和借页明显过强，后期账额偏低。下一步调数值。
