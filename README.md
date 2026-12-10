# Listening Room

在线网页：https://qianchi-zhang.github.io/listening-room/

Qian03 的个人听歌周报 / 月报 / 年报，参考 Last.fm Listening Report 的视觉结构，使用自己的 Cloudflare aScrobble 播放账本。纯静态网页，无前端依赖，不调用 Last.fm API。

## 本地预览

需要 Node.js 22+ 和 Python 3。

```sh
npm test
npm start
```

打开 http://127.0.0.1:4186 。

## 更新真实数据

```sh
npm run sync
```

同步脚本从本机 aScrobble 的已登录凭据读取独立 Cloudflare KV 长期档案，仅执行读取。归档资源标识保存在被 Git 忽略的 `.private/archive.json`。可通过 `ASCROBBLE_CREDENTIALS` 和 `CF_ARCHIVE_NAMESPACE` 覆盖本地配置。凭据过期时先在 aScrobble 中刷新 Cloudflare 登录。脚本只输出聚合统计和公开音乐元数据，不导出凭据、原始账本、后台地址、账号资源标识或错误日志。

封面及元数据按 Apple 曲目 ID 批量查询 iTunes Lookup，每批最多 40 个，间隔 3.1 秒，并复用缓存；缺失封面再逐条补充（最多 45 个）。查询失败时保留既有结果。艺人照片单独维护于 `public/data/portraits.json`，不把专辑封面当作人像。图片权利归相应权利人。

更新后提交 `public/data/report.json` 并推送 main，GitHub Actions 会测试并部署 `public/`。仓库 Settings → Pages 的 Source 需为 GitHub Actions。云端报告每 30 分钟自动检查更新；网页打开时及每 30 分钟读取最新报告，连接失败保留已有内容。报告未变化时不重写快照。切勿将 Cloudflare 管理 OAuth、Apple token 或 Last.fm secret 添加到前端。

## 统计口径与限制

- 使用 Asia/Taipei（UTC+8），周五至周四，与 Last.fm 原网页的用户时区不一定相同。
- 当前账本滚动保留最近 1,000 条，最早一天可能截断；完整报告仅从随后完整日期开始生成。当前周/月标记为进行中。
- 只在上期也完整覆盖、当前周期已结束时比较；不将缺失数据当作零。
- 同名专辑、同名歌曲按艺人区分；重复播放分别计数，不武断去重。
- 播放时间是现有 scrobbler 推断/记录的时间，不保证是播放器的原始精确时间；既有算法可能漏记。
- 不提供无法从账本可靠推导的终身新发现率、全球收听指纹或真实收听分钟数。
- 独立归档已实现：`archive/worker.mjs` 每 10 分钟读取原账本，按月增量合并到私有 KV，不设置 TTL、不主动删除历史，不修改源存储。HTTP 一律返回 404，workers.dev 和预览地址禁用。网页发布与归档分离，动态报告无需重新部署 GitHub Pages。归档无变化时不重写索引。

Last.fm 于 2026-12-01 起要求读取 API 的 key 持有人订阅 Pro；现有 key 的 scrobble 写入仍可免费使用。本项目不依赖 Last.fm API，也不将 Last.fm 的网页快照作为生产数据。

## 独立长期归档

本机部署：先在 aScrobble 登录 Cloudflare，然后运行 `CF_KV_NAMESPACE=<源命名空间> node scripts/deploy-archive.mjs`。脚本复用或新建 `listening-room-archive` KV、先归档现有记录，再部署同名独立 Worker 和每十分钟的 Cron。部署配置保存在 `.private/archive.json`，不进入仓库。不要同时部署多个归档写入者。

按月份保存 `plays:YYYY-MM`，`manifest:v1` 记录总数、各月计数、覆盖时间及最近同步。重复同步幂等；源记录被滚动清除不删除档案；重复时间戳使用 occurrence index 保留重复次数。Cloudflare KV 为最终一致性存储，同步和可见性可能延迟。单个写入者每十分钟运行，避免并发手动归档。

没有逻辑条数上限，但仍受 Cloudflare 配额及账户可用性约束；不是无限容量承诺。如果归档任务停机太久、期间新增超过源账本保留量，仍可能丢记录。此前丢失的数据需从其他备份补齐。

每条记录保留 `timestamp_iso`，按台北时间月份分区仅用于控制单次读写大小，不丢弃日/小时明细。周、月、年报均由同一份逐条记录按日期范围聚合。起始年份标记为部分年份；年图表按月展示，但底层仍保留每天/每小时统计。

## 报告界面与热力图

页面按 Last.fm 2025 版报告样式重新实现，参考调查与差异见 [docs/rebuild-audit.md](docs/rebuild-audit.md)。包含周/月/年切换、榜首图片与详情弹窗、归档内新发现、比例环图、个人收听指纹、Apple分类趋势、发行年代、24小时时钟及全年日历。日历按月/日展示，未知历史使用斜纹，零播放为淡蓝，最高日为白色；点击显示日汇总。

`public/data/portraits.json` 独立保存经核对的艺人照片映射，不使用专辑封面冒充人像。当前为Last.fm公开页面照片URL，未使用Last.fm API；新增艺人可继续补映射，亦可改用经核对的Apple Music艺人照片。图片权利归原权利人。

同步时批量获取Apple曲目元数据并在 `.private/apple-metadata.json` 缓存，用于分类、年代与完整歌曲时长估算；缺失项不推测。公开JSON只包含报告和日聚合，不包含原始播放流水或凭据。初始归档之前的历史不能自动恢复。

## 自动报告服务

`node scripts/deploy-live.mjs` 部署报告 Worker，Cron 为 `*/30 * * * *`。网页打开时、返回前台时和每 30 分钟读取最新报告。仅公开聚合报告；原始账本与授权凭据保持私有。初始快照和元数据随部署嵌入，后续保存在独立 Durable Object 中，不占 KV 写入额度。报告超过单值大小限制时分块事务保存。Cron 每半小时刷新；打开网页时若报告检查已超过半小时，也会触发一次后台刷新。

主采集器自动保存录入、待提交和已提交状态；长期归档每 10 分钟增量保留播放记录。报告合并最新源账本，未归档的新歌也可计入。源账本滚动保留 1,000 条，长期归档不设条数上限，但受平台配额限制。

### 历史报告与总榜

`history-report.html` 复用周期报告的布局、圆环、榜单、年代选择和日历；`history.html` 提供完整历史排名、搜索、按次数/完整曲长排序和详情。两者使用同一份本地总账本，独立于线上周期报告，目前为生成时的静态快照，不宣称每半小时自动刷新。

本地运行 `npm run build:history`：读取 `.private/combined-history/ledger.json`、可选的 `.private/history-current.json`、已有生产匹配结果与缓存，生成可发布的 `public/data/history.json` 和 `history-report.json`。只发布聚合结果，不发布逐首时间戳、原始导出或认证资料。构建需要本机私有资料，Pages 部署直接使用已生成文件。

次数保留 Apple daily 的权重，并与已去重的 Last.fm/线上档案合并；排除视频。完整曲长用于估算听歌时长。专辑按生产 MusicBrainz release-group / Apple album ID 的已证实别名归并，包含 EP、单曲、现场等发行；曲长候选的其他版本不自动替代原专辑。缺失专辑只允许原 catalog ID 的艺人、歌名一致的官方记录补全。无法确认归属仍计入歌曲/艺人/总播放，但不虚构专辑。

跨台北午夜且无法定位的日桶计入总榜，不强行分配日期。收听时钟只统计精确时间或唯一候选小时；无记录日期显示未覆盖。时间分布与分类的覆盖量单独标明。
