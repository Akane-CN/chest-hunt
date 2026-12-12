[English](FIBER.md) | 中文

# Fiber 赏金

一局记上链之后有两份奖励：
- **账本卡或碎片**：和以前一样，由无私钥的铸币 lock 在 L1 铸出。
- **一笔 CKB 赏金**：由游戏运营方通过 [Fiber](https://github.com/nervosnetwork/fiber) 支付。

赏金能送到每一位玩家手里：
- **有 Fiber 节点、并且和 LSP 有通道：** 几秒钟内经通道到账。
- **没有：** 在 L1 上领取。没有节点、没有通道、甚至一个 CKB 都没有的玩家都能领。
- **没人领取：** 退回运营方。

**视频。**
- [操作演示](../reports/demo/embers-fiber-demo.mp4)，3 分 30 秒：测试网上的真实网页，三种结局都有。
- [原理动画](../reports/demo/embers-fiber-explainer.mp4)，1 分 55 秒：用动画讲解协议。

两段都有中英字幕。

## 谁运行什么

| 部分 | 谁运行 | 是什么 |
| --- | --- | --- |
| 游戏 | 静态网站（GitHub Pages） | 不变。只在领取赏金时调用运营方的 API |
| 运营方 API | 游戏运营方 | [operator/](../operator/)：在链上核对结果，再由运营方节点付款 |
| 运营方 Fiber 节点 | 游戏运营方 | 支付赏金；与 LSP 有通道 |
| LSP | 运营方或第三方 | 常驻在线的 Fiber 节点，运行 [fiber-claim-cell](https://github.com/Akane-CN/fiber-claim-cell) 的 LSP 模块（RFC 0001：异步收款） |
| 玩家 | 浏览器 + 钱包；Fiber 节点可选 | 保管原像；在 L1 领取，或经通道收款 |

## 流程

1. **登记（每个钱包一次）。**
   - 钱包签一次名。页面由这个签名推导出一批原像 `r`，原像不会离开玩家这边。
   - 页面把它们的哈希 `H` 连同玩家的 L1 lock 交给 LSP。
   - 如果页面能连上玩家自己的 Fiber 节点，也一并登记。
2. **把一局记上链。** `embers-run` 在链上重放磁带，结果 Cell 里写着玩家的 lock。
3. **请求赏金。**
   - 页面调用 `POST /api/bounty`，带上结果的 out point、接收方 id 和 `auth_hash`。
   - 运营方从链上读回结果 Cell，检查这个输出的类型是 `embers-run`，并等它确认 3 个区块。
   - 运营方重新计算 `receiver_id = sha256(玩家 lock hash ‖ auth_hash)`。这正是 LSP 自己推导 id 的方式，所以这个接收方只能付给打这一局的 lock。
   - 然后向 LSP 为玩家的某个 `H` 开出的 hold invoice 付款。
   - 每个结果只付一次。
4. **LSP 扣住付款。** 没有 `r`，谁也结算不了。
   - **A 路：** 能连上玩家的节点。
     - 页面让玩家节点用同一个 `H` 开发票，LSP 经两者之间的通道转过去。
     - 玩家节点用 `r` 收款，`r` 回到运营方，付款完成。
     - 测试网上约 6 秒。
   - **B 路：** 没有节点，或者玩家不在线。
     - LSP 把扣除手续费后的赏金锁进一个 claim Cell（`async-claim-lock`）：它只能付给玩家的 lock，过期后只能退给 LSP。
     - 页面先从链上读回这个 Cell 核对，再决定是否信任它。
     - **领取**交易只花这个 Cell，手续费也从它出：不需要签名，玩家也不需要有自己的 CKB。
     - 领取把 `r` 公开在链上；LSP 读到后向运营方结算。
   - **没人领取：** LSP 收回过期的 Cell，然后取消扣住的付款，钱回到运营方的节点。
     - 临近期限时页面不再提供领取，避免和退回抢跑。

```mermaid
flowchart LR
    O["运营方节点"] -- "按 H 开的 hold invoice" --> L["LSP 扣住"]
    L -- "玩家节点在线（A）" --> N["玩家的通道"]
    L -- "无节点 / 不在线（B）" --> C["L1 上的 claim Cell"]
    C -- "用 r 领取，无需签名" --> P["玩家的 L1 地址"]
    C -- "过期" --> R["退回 LSP；付款取消 → 运营方"]
```

## 测试网结果

全部使用真实的 Fiber 节点（fnn v0.10.1，运营方 → LSP → 玩家节点），连接 CKB 测试网，并通过真实的游戏页面完成。记录：[reports/fiber-bounties.json](../reports/fiber-bounties.json)。

| 结局 | 经过 | 检查 |
| --- | --- | --- |
| A：经通道到账 | 通关一局（[结果](https://testnet.explorer.nervos.org/transaction/0x8b820755aa37c5e1bb9429d9bd52ac032714b29141e526dce1b7b51951587fe7)）得 300 CKB 赏金。付款后 6 秒转到，玩家通道增加 299.7 CKB | 8/8 |
| B：在 L1 领取 | 300 CKB（[结果](https://testnet.explorer.nervos.org/transaction/0xae87bb4b5102699afc7a7b3e1ef24b44df5c169aa8c3c582d6fd27fd0956e901)）→ [claim Cell](https://testnet.explorer.nervos.org/transaction/0x004f68dc543dd4921221a4a1ad9437fbdbf634500949fa6b337804cc8f711ba2) → [领取](https://testnet.explorer.nervos.org/transaction/0x56c064e0f0bb78cfd045b176f71f890d2b2bdb28af776985074a26de98429ce0)：一个输入，一个输出，298.7 CKB 付给玩家，无需签名。之后运营方的付款成功 | 8/8 |
| C：没人领取 | 200 CKB → [claim Cell](https://testnet.explorer.nervos.org/transaction/0x6835cfa9ed1d79e6c79945a7129803cd703974159a6c810f4472bd2797a367a6) → [退回](https://testnet.explorer.nervos.org/transaction/0x0756ed42de1a0995119da78f14345fa159a1f154aa5b3d6798b42a6305c4e3a9)。运营方的付款干净地失败，通道余额与之前分毫不差。（领取期限用 LSP 模块的测试开关缩短到 150 秒） | 6/6 |

每种结局各跑了两次：一次作为测试，一次用来录视频。运营方逻辑另有 5 项单元测试（`npm run test:operator`），覆盖：赏金规则、解码真实的结果 Cell、每个结果只付一次、接收方绑定、确认数、每日上限、付款失败后重试。

## 赏金规则

这是运营方自己的规则，写在 [operator/bounty.ts](../operator/bounty.ts)：

| 对局 | 赏金 |
| --- | --- |
| 通关 | 300 CKB |
| 未通关 | 100 CKB，每熬过一夜再加 50 CKB |
| 放弃，或一场都没过 | 无 |
| 每位玩家 | 每天最多 5 笔 |

LSP 收取的手续费：
- A 路：0.1%。
- B 路：1 CKB 加 0.1%，用来支付领取交易。

## 为什么账本卡留在 L1

一种设想是运营方和 LSP 之间每种卡开一条通道。这一段没问题：7 种 xUDT 就开 7 条通道，两个节点都是我们的，可以把自己的代币加进白名单。问题出在别处：
- **LSP → 玩家这一段。**
  - A 路要求每位玩家都和 LSP 有每种卡的通道，并预先存入那种代币，才能收到一张卡。
  - B 路的 xUDT claim Cell 要占约 211 CKB。其中 142 CKB 由 LSP 为玩家的代币 Cell 垫付，再按 RFC 0001 从代币数量里扣回。一张卡扣不出这笔钱，所以每张卡都要运营方贴约 142 CKB。
- **供给。**
  - 现在只有无私钥的铸币 lock 能造出卡，而且只能为同一笔交易里销毁的结果 Cell 铸造。
  - 改成走 Fiber，运营方就得先持有库存，于是谁拿到卡变成由库存持有者决定。
- **端到端。** fiber-claim-cell 的 xUDT 路径只在脚本层面测过，没有端到端跑过。

所以，卡留在不需要信任任何人就能验证的地方；每条通道本来就能走的 CKB，交给 Fiber。

灰烬碎片可以互换，数量也更大。等 xUDT 端到端测通，它会是第一个值得搬上 Fiber 的代币。

## 自己跑一遍（不常驻）

`scripts/fiber/env.mts` 会连接 CKB 测试网，启动四部分：运营方节点、LSP 节点、一个玩家节点（用于 A 路），以及 LSP 模块和运营方 API。节点密钥和通道在多次运行之间复用，停掉之后不留任何常驻进程。

```bash
TESTNET_PRIVATE_KEY=0x… FNN_BIN=…/fnn FNN_CONFIG_TEMPLATE=…/fiber/config/testnet/config.yml npm run fiber:env
```

提供一个测试构建的游戏：

```bash
(cd game && npm run build:test && npx vite preview --outDir dist-test --port 4174)
```

打开 `http://localhost:4174/?operator=http://127.0.0.1:18400&rpc=http://127.0.0.1:18114/`。

浏览器测试会驱动真实页面，每次跑一种结局：

```bash
(cd game && SCENARIO=B TESTNET_KEY_FILE=… node tests/e2e/fiber-ui.cjs)
```

`SCENARIO` 可以是 `A`、`B` 或 `refund`；`refund` 需要用 `CLAIM_EXPIRY_SECONDS=150` 启动环境。加上 `DEMO=1 VIDEO_DIR=…` 就会录像。`scripts/fiber/stitch.mjs` 按字幕切分录像，并加速等待的部分。

常驻部署见 [DEPLOY.zh-CN.md](../DEPLOY.zh-CN.md#7-fiber-赏金可选)。

## 信任什么

- **赏金是运营方的馈赠。** 没有脚本强制运营方付款；但钱一旦付出，只会到玩家手里，或者回到运营方。
- **LSP 拿不走赏金。** 它只有在玩家收到钱、`r` 公开之后才能向上游结算。B 路的 claim Cell 由 lock 约束：过期前只能付给玩家的地址，过期后只能退给 LSP。
- **玩家节点的 RPC。** A 路里页面会连玩家自己的 Fiber 节点，节点必须允许游戏的源（`rpc.cors_enabled` 加 `cors_allowed_origins`）。页面只调用 `node_info` 和 `new_invoice`。但被允许的源上的任何页面都能调这个 RPC，所以只允许游戏自己的源。
- **收款种子存在哪里。** 种子存在浏览器的 `localStorage` 里。签名确定的钱包可以在另一台设备上恢复它；JoyID 这类 passkey 钱包不行，它们的收款身份只存在登记时用的那个浏览器里。

## 限制

- 还没有常驻部署：构建时没有配置运营方地址（`VITE_OPERATOR_URL`），线上网站就不显示 Fiber 入口。
- 只有页面开着、并且在 LSP 的唤醒窗口内（演示中是 20 秒），页面才会走 A 路；否则赏金走 B 路。
- 一次登记里的节点不能更换。加上节点会登记出第二个接收方 id，它有自己的一批哈希。
- B 路会占用 LSP 自己在 L1 上的 CKB，直到领取或退回。claim Cell 里放着赏金，外加约 130 CKB 的 Cell 容量。LSP 靠结算掉的 Fiber 付款拿回赏金，容量也会收回。
