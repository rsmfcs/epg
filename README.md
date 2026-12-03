# 每日自动更新迷你 EPG

本项目构建精简版 EPG（只含 `channels.txt` 中的频道），通过 GitHub Pages 发布。

## 自动更新机制

采用双重触发：

- GitHub Actions 原生定时任务：UTC 每天 00:17、06:17、12:17、18:17（北京时间每天 08:17、14:17、20:17、次日 02:17）。
- Cloudflare Worker 外部巡检：每小时 UTC 第 57 分钟（北京时间每小时 :57）运行，在 GitHub 主任务 `:17` 和备用任务 `:47` 之后检查。若已有正在运行的任务，或最近 6 小时内有成功完成的构建，则跳过；若超过 6 小时没有成功构建，则调用 GitHub `workflow_dispatch` 补跑。最近 1 小时内刚失败的任务会暂缓重试，避免连续触发。

外部定时器的代码在 `scheduler/worker.js`。GitHub Actions 仍负责运行 `build_epg.py`、提交生成文件并发布 Pages；Worker 不接触节目源或 EPG 文件。

## 启用 Cloudflare 外部定时器（首次需要手动配置）

### 1. 创建 GitHub Fine-grained Personal Access Token

在 GitHub 打开 **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**：

- Token name：`epg-cloudflare-scheduler`
- Expiration：建议按自己的安全策略设置，并在到期前轮换
- Repository access：仅选择 `rsmfcs/epg`
- Repository permissions → **Actions：Read and write**

生成后立即复制 Token。不要把 Token 写入仓库文件，也不要发到聊天中。

### 2. 创建 Cloudflare Worker

1. 登录 Cloudflare Dashboard → **Workers & Pages** → **Create** → **Create Worker**。
2. Worker 名称填写 `epg-external-scheduler`。
3. 创建后打开 **Edit code**，将本目录的 `worker.js` 全文粘贴并保存部署。
4. 打开 Worker 的 **Settings → Variables and Secrets**，新增 Secret：
   - Name：`GH_TOKEN`
   - Value：刚才生成的 GitHub Token
5. 在 Worker 的 **Settings → Triggers → Cron Triggers** 添加：
   - 删除旧的 `17 */6 * * *`，改为只保留 `57 * * * *`。
   - 时区为 UTC；即北京时间每小时第 57 分钟运行。Worker 会在 GitHub 主任务及 30 分钟备用任务之后检查是否需要补跑。
6. 保存后，在 Worker 的 **Logs** 中查看后续定时触发记录。

### 3. 验证

访问 Worker 的默认地址，应返回 JSON，其中 `cron` 为 `57 * * * * UTC`、`check_interval` 为 `hourly`，且 `token_configured` 为 `true`。这只验证 Worker 配置，不代表 GitHub 构建已经完成。若检测到最近 6 小时没有成功构建，Worker 会在下一次每小时巡检时触发 `workflow_dispatch`。

如果 GitHub Token 过期或撤销，Worker Logs 会记录 dispatch 失败；更新 Cloudflare Secret 即可恢复。

## 手动更新

仓库 **Actions → Update EPG → Run workflow** 可手动运行。

## Pages 地址

主地址：

```
https://rsmfcs.github.io/epg/epg.xml.gz
```

备用地址（可能有缓存）：

```
https://cdn.jsdelivr.net/gh/rsmfcs/epg@main/epg.xml.gz
```

## 频道单

`channels.txt` 是频道裁剪清单。新增频道时更新该文件并提交；也可在 `.github/workflows/epg.yml` 的 `M3U_URLS` 中配置直播源地址，让构建脚本自动提取频道。

## 文件说明

| 文件 | 用途 |
|---|---|
| `build_epg.py` | 下载社区 EPG 源、按频道清单裁剪并生成 gzip |
| `channels.txt` | 频道 ID 清单 |
| `epg.xml.gz` / `epg.xml` | EPG 构建产物 |
| `.github/workflows/epg.yml` | GitHub Actions 构建工作流 |
| `scheduler/worker.js` | Cloudflare 外部定时触发器 |
| `scheduler/wrangler.toml` | Worker Cron 配置（UTC） |

数据源：`live.fanmingming.cn`（7 天历史）及 `epg.112114.xyz`（补充频道）。
