# 托管图标 R2 停写清理（Icon GC）

本文档说明如何人工运行 `apps/worker/scripts/gc-managed-icons.mjs`，清理 Dockmark 托管图标在 R2 中已无 D1 引用的废弃对象。

预览和删除均需联网访问 Cloudflare。只有单元测试可以离线执行。脚本会对照仓库配置校验数据库与桶的组合，按数据库名称查询 D1，忽略外部配置中的数据库 ID。PR 预览只能使用仓库指定的预览桶及同一 PR 对应的数据库。

## 1. 适用范围

- 只处理当前命名空间内、符合托管键格式 `icons/sha256/<64 位小写十六进制 SHA-256>.(png|jpg|webp|gif|ico)` 的对象。
- 开发/生产配置（顶层或 `--env production`）的命名空间前缀为空；带 `PREVIEW_PR_NUMBER` 的配置只处理 `pr-<number>/icons/sha256/`。
- 不处理 KV、浏览器缓存、旧的非托管 R2 对象、其他 PR 前缀，也不会改动任何业务代码、D1 数据或 workflow。
- 不提供自动定时清理；必须由运维人员手动执行。

## 2. 安全边界

- **默认只预览**：不加 `--delete` 时只做只读操作（D1 `SELECT` 与 R2 列表），不会发出任何删除请求。
- **显式确认**：删除必须同时提供 `--delete` 和与解析目标完全一致的 `--confirm <bucket>/<命名空间前缀>icons/sha256/`。确认值不匹配会在任何 D1/R2 请求之前失败。
- **绑定来源**：数据库名与桶名只从实际 Wrangler 配置（默认 `apps/worker/wrangler.jsonc`）解析，脚本不接受自定义桶、数据库或任意前缀。
- **命名空间校验**：R2 返回的任何不在当前前缀内的键都会让运行立即中止；前缀内但不符合托管键格式的键只报告为忽略，永不删除。
- **D1 是事实源**：分页读取所有 `items`（含 hidden、archived，不按状态过滤）与 `categories` 的引用；任一查询失败、返回非 JSON、`success` 不为 true、行结构异常、`icon_type = 'r2'` 的引用不是合法托管键，都会立即停止且不删除任何对象。
- **共享引用**：同一逻辑键被多个服务引用时只要 D1 中存在任一引用就保留。分类的 `icon` 值若恰好等于某个托管键，也会保守地视为引用。
- **删除前重查**：每个候选对象删除前都会再次只读查询 D1 中该逻辑键的引用数；若已被引用则跳过，若查询失败则停止运行。
- **逐对象删除**：每次 R2 `DELETE` 只发送一个键。
- **分页保护**：R2 列表按 `is_truncated` 与 `cursor` 翻页；缺少 cursor、cursor 重复、跨页重复键、超出页数上限都会中止运行。D1 引用按固定页大小分页读取并检测重复 id。
- **宽限期**：默认 24 小时（`--grace-hours` 可调整）。上传时间缺失、无效、位于未来或距今不足宽限期的未引用对象一律跳过并报告原因。

## 3. 必须停写

在预览到执行删除的整个期间，必须先停止所有可能写入 Dockmark 的操作，并保持停止状态直到删除完成：

- 停止用户对服务、分类图标的创建、编辑、删除与导入操作。
- 停止浏览器端/Worker 端的图标发现与上传。
- 停止任何部署、数据导入导出或其他会写入 D1 或 R2 的任务。

原因：D1 与 R2 之间没有事务。删除前的 D1 重查只能缩小竞态窗口，无法消除竞态；如果在清理期间有新的服务引用被写入 D1，对象仍可能被误删。停写是正确性的前提，而不是可选建议。

## 4. 风险与限制

- **删除不可恢复**：R2 对象删除是永久操作，脚本不提供备份、回收站或撤销。执行删除前请先完成预览并确认报告。
- **D1/R2 竞态**：即使停写，仍存在外部直接写入或旧进程残留写入的极端风险；脚本通过宽限期、引用集合与删除前重查降低风险，但不保证跨系统原子性。
- **时间戳依赖**：宽限期依赖 R2 列表返回的上传时间（`uploaded` 或 `last_modified`）。时间戳缺失或异常的未引用对象会被跳过而不是删除，需要人工确认后另行处理。
- **缓存**：脚本不清理 KV 导航缓存或浏览器缓存；已缓存客户端可能短暂请求到已删除的图标地址。
- **运行依赖**：D1 引用读取通过已安装的 workspace Wrangler CLI（`wrangler d1 execute ... --remote --json`）执行；R2 列表使用 Cloudflare REST API（Wrangler 当前 CLI 不提供 `r2 object list`），删除沿用项目已有的 R2 批量键删除 REST 接口并每次只发送一个键。需要环境变量 `CLOUDFLARE_ACCOUNT_ID` 与 `CLOUDFLARE_API_TOKEN`。
- **删除中途失败**：运行会立即停止并输出部分报告（含已删除键）；重新运行预览是幂等的，可按新报告重试。
- **预览配置限制**：带 `PREVIEW_PR_NUMBER` 的配置若指向配置中 production 环境的 `ICONS` 桶会被拒绝；`production` 环境出现 `PREVIEW_PR_NUMBER` 也会被拒绝。
- **测试范围**：单元测试只使用注入的假 D1/R2 适配器，不访问 Cloudflare；真实远程 API 行为需运维在预览模式中先核对。

## 5. 使用步骤

在仓库根目录执行（需先完成第 3 节的停写）：

### 5.1 预览（默认）

```sh
corepack pnpm --dir apps/worker exec node scripts/gc-managed-icons.mjs
```

生产环境预览（显式选择 Wrangler environment）：

```sh
corepack pnpm --dir apps/worker exec node scripts/gc-managed-icons.mjs --env production
```

输出为 JSON 报告，包含：解析后的目标（桶、数据库、命名空间前缀、确认令牌）、D1 引用统计、`candidates`（可删除候选）、`skipped`（宽限期/时间戳原因）、`ignored`（前缀内非法托管键）以及汇总计数。预览模式下 `deleted` 始终为空。

### 5.2 确认删除

只有核对预览报告无误后才可执行，并且 `--confirm` 必须与报告中的 `target.confirmToken` 完全一致：

```sh
corepack pnpm --dir apps/worker exec node scripts/gc-managed-icons.mjs \
  --env production \
  --delete \
  --confirm dockmark-icons-production/icons/sha256/
```

预览 PR 配置示例：

```sh
corepack pnpm --dir apps/worker exec node scripts/gc-managed-icons.mjs \
  --config path/to/wrangler.preview.generated.jsonc \
  --delete \
  --confirm dockmark-icons-preview/pr-33/icons/sha256/
```

### 5.3 选项

| 选项                    | 说明                                                       |
| ----------------------- | ---------------------------------------------------------- |
| `--config <path>`       | Wrangler JSONC 配置路径，默认 `apps/worker/wrangler.jsonc` |
| `--env <name>`          | Wrangler 环境名，例如 `production`                         |
| `--delete`              | 启用删除模式，必须配合 `--confirm`                         |
| `--confirm <token>`     | 必须等于 `<bucket>/<命名空间前缀>icons/sha256/`            |
| `--grace-hours <hours>` | 宽限期小时数，非负有限数，默认 `24`                        |
| `-h`, `--help`          | 显示帮助                                                   |

## 6. 测试

```sh
node --test scripts/icon-gc.test.mjs
```

测试使用假适配器覆盖：Wrangler JSONC 解析、实际绑定解析、预览命名空间与生产桶保护、托管键校验、共享引用与分类引用、忽略键、宽限期与缺失/未来时间戳、R2 游标分页及异常、D1 分页与失败停止、删除前重查、精确确认、逐键删除与部分失败报告。测试不会执行任何远程操作。
