[English](README.md) | 中文

# 宝箱猎人 · Chest Hunt

> **项目更名：余烬（Embers）。** 这个仓库原名 chest-hunt。"宝箱猎人"验证了底层机制：新玩家不需要任何准备就能收到 Fiber 付款，没人领的钱自动退回。正式参赛作品是基于同一机制的卡牌构筑游戏《余烬》，规则见 [docs/RULES.zh-CN.md](docs/RULES.zh-CN.md)，可玩的客户端在 [game/](game/README.zh-CN.md)，Rust 规则引擎在 [engine/](engine/)，链上脚本在 [contracts/](contracts/README.zh-CN.md)：磁带验证、账本卡代币、委托奖励发放（已部署到测试网）。下文是宝箱猎人阶段的说明，保留作为原理演示。

**官方往你手里塞一个待开启的宝箱：你什么都不用准备，没有 CKB、没有 Fiber 通道，打开就能真实到账；不打开，宝箱到期自己飞回官方宝库。**

一个跑在 CKB 测试网上的寻宝游戏，用来展示 [Fiber Network](https://github.com/nervosnetwork/fiber) 的一项能力：**给一个毫无准备的新人付款，没人领的钱自动原路退回，中间没有人托管。**

> 只用 CKB 测试网，代币没有任何价值。不是空投，不能赚钱。

## 先看一看

[**3 分钟录屏**](reports/demo/chest-hunt-demo.mp4)：一个什么都没准备的新玩家打开一个宝箱、放着另一个不管、看它飞回官方宝库。全程在 CKB 测试网上用真实的 Fiber 节点完成，底部黄色一行是官方宝库通道的实时读数。为了录屏，倒计时被缩短到 7 分钟，等待部分快进了 20 倍。

![录屏分镜](reports/demo/storyboard.png)

## 状态

线上黑客松作品，2026-12-15 截止，采用 build in public 的方式开发。

- [x] 第 1 天：Fiber 节点、链上领取、到期退回在测试网上跑通；最小的"找到宝箱 → 官方付款 → 网页开箱"跑通（[开发日志](docs/devlog/2026-12-08.zh-CN.md)）
- [x] 第 2 天：fiber-claim-cell 可从 GitHub 安装；第一版玩家页面，输入宝箱码、点开箱都在真实页面上跑通（[开发日志](docs/devlog/2026-12-09.zh-CN.md)）
- [x] 第 3 天：完整体验录屏（开箱、飞回）（[开发日志](docs/devlog/2026-12-10.zh-CN.md)）
- [ ] 三类宝箱、邀请、全站动态、排行榜、数据页
- [ ] 公开体验网址

需求与计划见 [docs/PRD.zh-CN.md](docs/PRD.zh-CN.md)。

## 怎么做到的

1. 玩家打开网页，浏览器本地生成一个钱包，签一次名，向 LSP 注册收款能力。
2. 玩家找到宝箱码，游戏服务向 LSP 要一张发给他的 **hold invoice**，官方宝库节点付款。钱被锁在通道里，还没真正交出去。
3. 玩家没有通道，LSP 把这笔钱锁进链上的 **claim cell**，只有该玩家能领。
4. 开箱：玩家页面在链上提交领取交易，不需要签名，也不需要玩家持有 CKB。领取时公开的原像让 LSP 向宝库结算。
5. 没人开：claim cell 到期退回 LSP，LSP 取消 invoice，官方宝库的付款原路退回。

## 复用与新做

| 部分 | 来源 |
| --- | --- |
| claim cell 锁脚本、LSP 模块、领取与校验逻辑、测试网节点脚本 | npm 依赖 [fiber-claim-cell](https://github.com/Akane-CN/fiber-claim-cell)，直接从 GitHub 安装并固定提交（见 [package.json](package.json)） |
| 游戏服务（宝箱、兑换，并托管玩家页面） | 本仓库 [server/](server/)，比赛期间新做 |
| 玩家页面（本地钱包、输入宝箱码、开箱） | 本仓库 [web/](web/)，比赛期间新做 |
| 端到端脚本、通道容量测试 | 本仓库 [scripts/](scripts/)，比赛期间新做 |
| 宝箱界面、三类宝箱、邀请、数据页 | 比赛期间新做（进行中） |

## 本地运行

需要：Node.js 22、Rust（编译 Fiber 节点）、全局可用的 Playwright Chromium、一个有测试网 CKB 的私钥（[水龙头](https://faucet.nervos.org)，首次运行约需 3,000 CKB）。

```bash
git clone https://github.com/Akane-CN/embers
```

```bash
cd embers && npm install
```

`npm install` 会从 GitHub 安装 fiber-claim-cell 并当场编译。

编译 Fiber 节点（v0.10.1）：

```bash
git clone --branch v0.10.1 https://github.com/nervosnetwork/fiber && (cd fiber && cargo build --release -p fiber-bin)
```

跑端到端：

```bash
TESTNET_PRIVATE_KEY=0x... NODE_USE_ENV_PROXY=1 FNN_BIN=/path/to/fiber/target/release/fnn FNN_CONFIG_TEMPLATE=/path/to/fiber/config/testnet/config.yml npm run e2e:local
```

脚本会在本机起 Fiber 节点、在测试网开通道（状态保存在 `FIBER_E2E_DIR`，默认 `/home/user/.fiber-e2e`，之后复用），然后构建玩家页面，用无头浏览器扮演一个全新玩家：输入宝箱码、等宝箱就绪、点开箱，报告写到 `reports/e2e-local.json`。`NODE_USE_ENV_PROXY=1` 只在需要经代理上网的环境里用到。

## 边界

- 只用测试网；fiber-claim-cell 的锁脚本和 LSP 模块只做过内部评审，没有第三方审计，不要用于主网。
- 比赛中官方宝库和 LSP 都由我们运行，只为演示。真实场景里 LSP 应由 Fiber 官方的 hosted LSP 或其他运营方提供。

## 许可

[Apache License 2.0](LICENSE)。
