[English](README.md) | 中文

# 余烬 · 链上验证脚本

`embers-run` 是一个 CKB type script：用和浏览器里同一份 Rust 引擎（浏览器里是 WebAssembly）在链上重放一局的磁带，并把结果认证进一个 Cell。任何人都能重跑同一份代码来核对结果。

## 测试网部署

| | |
| --- | --- |
| Code hash（二进制的 data hash） | `0xe70628d2dab44fd507d3550ab83da8576e4c7c1e34f2550e6e6ab51458db8c0c` |
| Hash type | `data2`（CKB-VM v2） |
| Cell dep | `0x42863a7ffbc93978c8206f053cb8d068300d4219f41855154b4e8a5d9a2d30ac` 第 0 个输出，dep type `code` |
| 规则版本 | 3 |
| 二进制 | 42,304 字节 |

脚本按 data hash 引用，不用 type id：code hash 唯一对应这个二进制和这套规则，谁也换不掉。规则改版就是重新部署。部署记录：[deployments/testnet.json](deployments/testnet.json)。测试网端到端记录：[reports/chain-e2e.json](../reports/chain-e2e.json)。

## 一局怎么上链

1. **开局**：一笔交易创建带本类型、玩家 lock 的**对局 Cell**。data 里写规则版本、玩家 lock hash、委托、携带的账本卡（布局见 [`embers-core/src/cells.rs`](../engine/crates/embers-core/src/cells.rs)）。
2. **种子**：提交对局 Cell 的区块哈希加上对局 Cell 的 out point，做 BLAKE2b（RULES §12）。区块出来之前谁都不知道，游戏方也选不了。
3. **游玩**：在浏览器里、链下进行。每个操作是磁带上的 1–4 个字节。
4. **结束**：一笔交易消耗对局 Cell，产出一个同类型的**结果 Cell**。磁带放在 witness（`WitnessArgs.input_type`），开局区块放在 `header_deps`。脚本检查：
   - 磁带里的区块哈希就是提交对局 Cell 的那个区块；
   - 磁带里的 out point 就是对局 Cell 的 out point；
   - 磁带的规则版本和账本卡与对局 Cell 一致；
   - 整盘磁带从头到尾合法重放到结束；
   - 结果 Cell 的 data 与重放结果逐字节一致：状态、通过场数、余烬、债务、清算值、最终状态哈希、磁带哈希。
5. **销毁**：结果 Cell 可以在没有同类型输出的交易里被消耗，比如领奖时，这样每个结果最多被兑付一次。

其他形状一律失败：对局 Cell 不能不留结果就消失，结果 Cell 也不能不结束对局就凭空产生。

## 退出码

| 代码 | 含义 |
| --- | --- |
| 1 | syscall 错误（例如 `header_deps` 里缺开局区块） |
| 5 | 交易形状不允许 |
| 6 | 对局 Cell 数据无效 |
| 8 | witness 里没有磁带 |
| 9 | 磁带无法解码 |
| 10 | 磁带的种子不是提交对局 Cell 的区块 |
| 11 | 磁带的种子来自另一个对局 Cell |
| 12 | 磁带的账本卡或规则版本与对局 Cell 不一致 |
| 14 | 结果 Cell 与重放结果不一致 |
| 20–25 | 重放拒绝磁带：版本不对、规则集不对、账本卡无效、非法操作、结束后还有操作、对局未结束 |

## 成本

在测试中，一整局重放约 70 万到 110 万 cycles；测试网上一局 9 场全过的结束交易，连同签名验证共 271 万 cycles。之前的 TypeScript 引擎在 ckb-js-vm 里做同样的事约需 3,000 万 cycles。

## 构建与测试

```bash
(cd embers-run && cargo build --release)   # 需要 clang 和 riscv64imac-unknown-none-elf target
(cd tests && cargo test --release -- --nocapture)
```

测试通过 ckb-testtool 在 CKB-VM 里用真实交易结构运行二进制：整局的正常结束（含 cycles）、伪造结果、篡改磁带、来自其他区块或其他对局 Cell 的磁带、不同的账本卡、缺少 header dep、无效的对局 Cell、销毁结果。

链上脚本在 [`scripts/chain/`](../scripts/chain/)：`deploy.mts` 部署二进制；`e2e.mts` 在测试网开一局、用 WebAssembly 引擎打完、展示节点拒绝伪造结果、诚实结束并读回结果 Cell。

用 rustc 1.97.0 和 clang 18 构建；换一套工具链不一定得到字节完全相同的二进制，使用前请先比对自己构建的 data hash。

构建备注：CKB-VM 不支持原子指令，所以脚本用 molecule reader 读 witness，从不克隆 `bytes::Bytes`（它的引用计数是原子操作）；链接时去掉了 unwind 表（`discard.ld`），省下约 6 KB 容量。

## 链上尚未检查

- 玩家确实持有对局 Cell 里写的账本卡（计划：检查开局交易里的卡牌代币）。
- 委托奖励的发放（计划：领奖交易销毁结果 Cell 并释放卡牌代币）。
- 玩家可以在结束前离线反复试同一个种子：结果仍然完全由磁带决定，但可以搜索最优打法。计划用同种子对决和时间限制来应对。
