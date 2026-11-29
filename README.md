# 每日自动更新迷你 EPG

GitHub Actions 每天自动构建精简版 EPG（只含你频道单里的频道，~300KB），通过 GitHub Pages 发布，地址永久不变。

## 部署步骤（5 分钟）

1. 登录 GitHub → 右上角 **+** → **New repository**
   - 名称：`epg`（随意），选 **Public**，**不要**勾选 README
2. 仓库页点 **uploading an existing file**，把本文件夹里的**全部内容**拖进去
   - 注意保持目录结构：`.github/workflows/epg.yml` 必须在这个路径
   - 拖整个文件夹会自动保留结构
3. 点 **Commit changes**
4. 开 Pages：仓库 **Settings → Pages → Source 选 `Deploy from a branch` → Branch 选 `main` / `(root)` → Save**
5. 等 1~2 分钟，浏览器打开验证（换成你的用户名）：
   ```
   https://你的用户名.github.io/epg/epg.xml.gz
   ```
   能下载就成功了
6. 每天北京时间 **06:30** 自动更新（仓库 **Actions** 页可看日志，也可点 **Run workflow** 手动跑）

## 使用

把播放器配置里的 EPG 地址改成（5 个运营商分组统一）：

```
https://rsmfcs.github.io/epg/epg.xml.gz
```

备用（Pages 打不开时试 jsDelivr，有约 12 小时缓存）：

```
https://cdn.jsdelivr.net/gh/rsmfcs/epg@main/epg.xml.gz
```

## 频道单变了怎么办

`channels.txt` 是裁剪清单。直播源加了新频道后，两种更新方式任选：

- **自动**：编辑 `.github/workflows/epg.yml`，把 `M3U_URLS: ""` 填上你的 m3u 地址（逗号分隔），每次构建自动提取新频道
- **手动**：本地把新 tvg-id 加进 `channels.txt` 传上去，或 Actions 里手动跑一次

## 文件说明

| 文件 | 用途 |
|---|---|
| `build_epg.py` | 构建脚本：下载社区源 → 按 channels.txt 裁剪 → gzip |
| `channels.txt` | 频道 id 清单（裁剪依据）|
| `epg.xml.gz` / `epg.xml` | 构建产物（Pages 直接发布这个）|
| `.github/workflows/epg.yml` | 定时任务：每天 06:30 构建并提交 |

数据源：`live.fanmingming.cn`（7 天历史）+ `epg.112114.xyz`（补充频道），均为社区每日维护。
