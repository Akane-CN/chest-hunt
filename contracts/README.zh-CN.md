[English](README.md) | 中文

# 余烬 · 链上脚本

两个 CKB 脚本，都用浏览器里跑的那份 Rust 规则引擎构建（浏览器里是 WebAssembly）：

- **`embers-run`**（type script）：在链上重放一局的磁带，把结果认证进一个 Cell；开局时还检查玩家确实持有这局带的账本卡。
- **`embers-mint`**（lock）：守住代币的铸造。每种账本卡和灰烬碎片都是 xUDT 代币，owner 都是这个 lock。任何人不用签名就能花费铸币 Cell，但只能铸出同一笔交易里销毁的结果 Cell 应得的数量。没有任何运营方持有能增发的私钥。

## 测试网部署

| | Code hash（二进制的 data hash） | Cell dep | 大小 |
| --- | --- | --- | --- |
| `embers-run` | `0x66922202b3f8e6ea4ce1ce0167d2457e11436f45f722f69f5d87393d4f545f4a` | `0x43a00903…1d8d` 第 0 个 | 46,120 B |
| `embers-mint` | `0xc78c1ff741e4912cd1a3dc0e33ac788d5e42624700600b988916738564f171a3` | `0x43a00903…1d8d` 第 1 个 | 26,320 B |
| xUDT（标准脚本，按 type id 引用） | `0x25c29dc317811a6f6f3985a7a9ebc4838bd388d19d0feeecf0bcd60f6c0975bb` | `0xbf6fb538…7f5f` 第 0 个 | |

两个脚本都用 `hash_type = data2`（CKB-VM v2），按 data hash 引用而不是 type id：code hash 唯一对应一个二进制和一套规则，谁也换不掉。规则改版就重新部署。完整记录见 [deployments/testnet.json](deployments/testnet.json)，包括每种代币的 type hash 和铸币 lock 的 args；`previous` 里保留了第一版部署（v1，不含代币）。

对局 type script 的 args：`embers-mint code hash ‖ xUDT code hash ‖ xUDT hash type`（65 字节）。

| 代币 | xUDT type hash |
| --- | --- |
| L1 星图残页 | `0xb307f6f9…a81d` |
| L2 黄铜齿轮 | `0xfb3fa983…dc0c` |
| L3 守夜血烛 | `0x40fef746…0fc6` |
| L4 亡者账簿 | `0x548aae7b…70a9` |
| L5 镜中契约 | `0x01f255b5…6a6b` |
| L6 空名之页 | `0xb7395236…caaa` |
| 灰烬碎片 | `0x4a634667…f3a2` |

测试网端到端记录：[reports/chain-e2e.json](../reports/chain-e2e.json)。

## 一局在链上怎么走

1. **开局**：一笔交易创建**对局 Cell**（type 为 `embers-run`，lock 为玩家自己的）。data 里写规则版本、玩家 lock hash、带的账本卡。每带一种卡，这笔交易就必须从玩家自己的 lock 花费至少一枚该卡的代币，代币在同一笔交易里回到玩家手中。
2. **种子与委托**：种子是「提交对局 Cell 的区块哈希 + 对局 Cell 的 out point」做 BLAKE2b（RULES §12）。委托由这个种子抽取：普通 70%、稀有 25%、传说 5%。区块出来之前，两者谁都不知道。
3. **游玩**：在浏览器里、链下进行。每个操作是磁带上的 1–4 个字节。
4. **结束**：一笔交易消耗对局 Cell，产出一个同类型的**结果 Cell**。磁带放在 witness（`WitnessArgs.input_type`），开局区块放在 `header_deps`。`embers-run` 先检查磁带属于这个对局 Cell（区块、out point、账本卡、规则版本），再完整重放，并要求结果 Cell 的数据与重放结果逐字节一致：委托、状态、通过场数、余烬、债务、清算值、终局状态哈希、磁带哈希。
5. **领奖**：一笔交易销毁结果 Cell，同时花费它所奖励代币的铸币 Cell。`embers-mint` 要求铸币 Cell 原样还回来（同一个 lock、容量不少、没有 type、没有 data），并且输出里铸出的数量正好等于奖励，收款方必须是玩家的 lock：

| 结果 | 奖励 |
| --- | --- |
| 通关且无债务 | 1 张委托卡 |
| 通关但有债务 | 降一档：传说 → 一张稀有，稀有 → 一张普通（由终局状态哈希第一个字节决定），普通 → 3 片灰烬碎片 |
| 未通关 | 每通过 1 夜（3 场）得 1 片灰烬碎片 |

输入里没有铸币 Cell 时，xUDT 拒绝任何增发。销毁结果 Cell 保证每个结果只兑付一次。这两条规则都写在 [`embers-core/src/cells.rs`](../engine/crates/embers-core/src/cells.rs)，脚本、测试和浏览器共用。

## 退出码

| 代码 | 脚本 | 含义 |
| --- | --- | --- |
| 1 | 两者 | syscall 错误（例如 `header_deps` 里缺开局区块） |
| 5 | run | 交易形状不允许 |
| 6 | run | 对局 Cell 数据无效 |
| 8、9 | run | witness 里没有磁带；磁带无法解码 |
| 10 | run | 磁带的种子不是提交对局 Cell 的区块 |
| 11 | run | 磁带的种子来自另一个对局 Cell |
| 12 | run | 磁带的账本卡或规则版本与对局 Cell 不一致 |
| 14 | run | 结果 Cell 与重放结果不一致 |
| 15 | run | 脚本 args 无效 |
| 16 | run | 这局带的某张账本卡，玩家并不持有 |
| 20–25 | run | 重放拒绝磁带：版本不对、规则集不对、账本卡无效、非法操作、结束后还有操作、对局未结束 |
| 30 | mint | args 无效 |
| 31 | mint | 铸币 Cell 没有原样还回 |
| 32 | mint | 领奖交易花费了已有的同种代币 |
| 33 | mint | 代币 Cell 数据太短 |
| 34 | mint | 代币铸给了不该得的人 |
| 35 | mint | 铸造数量与应得数量不符 |
| 36 | mint | 结果 Cell 无法解析 |

## 成本

测试中一整局重放约 60 万到 120 万 cycles，领一次奖约 11 万。测试网上结束一局 9 场全过的对局，连同签名验证共 271 万 cycles。之前的 TypeScript 引擎在 ckb-js-vm 里仅重放就要约 3,000 万。

## 构建与测试

```bash
(cd embers-run && cargo build --release)    # 需要 clang 和 riscv64imac-unknown-none-elf target
(cd embers-mint && cargo build --release)
(cd tests && cargo test --release -- --nocapture)
```

测试通过 ckb-testtool 在 CKB-VM 里运行两个二进制，以及真实的 xUDT 二进制（`tests/deps/xudt_rce`，就是测试网上部署的那份，来自 [ckb-production-scripts](https://github.com/nervosnetwork/ckb-production-scripts)，MIT）。覆盖：

- 整局的正常结束（含 cycles），以及结束交易可能出错的每一种情况；
- 持有与不持有卡时开局，包括别人的卡和不对的卡；
- 正常领一张卡，以及一次给多位玩家发碎片；
- 领奖时多铸、铸给别人、扣下铸币 Cell、没有销毁结果就铸、铸错代币；
- 没有铸币 Cell 时 xUDT 拒绝增发；
- 完整的「结束 → 领奖」流程。

链上脚本在 [`scripts/chain/`](../scripts/chain/)：

- `deploy.mts` 部署两个二进制，并为每种代币创建一个铸币 Cell。
- `e2e.mts` 在测试网上连续打局直到赢到一张卡，再带这张卡开一局；过程中展示节点拒绝伪造结果、超额铸币和不持有的卡。

用 rustc 1.97.0 和 clang 18 构建；换一套工具链不一定得到字节完全相同的二进制，使用前请先比对自己构建的 data hash。

构建备注：CKB-VM 不支持原子指令，所以脚本用 reader 读 molecule 数据，从不克隆 `bytes::Bytes`（它的引用计数是原子操作）。脚本哈希不经 molecule 库计算（`cells::script_hash`，测试中已和 ckb-types 的结果核对）。链接时去掉了 unwind 表（`discard.ld`），每个脚本省下约 6 KB 容量。

## 还没做

- 把奖励发给没有 CKB 的新玩家：奖励 Cell 需要约 142 CKB 容量。计划用宝箱猎人的 claim cell 发放机制。
- 浏览器通过钱包直接开局、结束、领奖。目前由 `scripts/chain/` 里的脚本用测试私钥完成。
- 玩家可以在结束前离线反复试同一个种子：结果仍然完全由磁带决定，但可以搜索最优打法。计划用同种子对决和时间限制来应对。
