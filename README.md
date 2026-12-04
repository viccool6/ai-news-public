# AI 新闻独立站

这是 `viccool6/ai-news-public` 的独立网站版本：沿用已确认的白色、深灰和风景主视觉，包含首页、全部情报、分类泡泡主题页、摘要新闻页和中英正文页。

## 当前状态

- 首次迁移导入 2,705 篇新闻，覆盖 2026 年 12 月 3 日导出时旧站登录后全部 136 页可见列表；此后新闻由本仓库独立采集和保存。
- 2,648 篇与本地恢复记录核对后复用，57 篇从旧站新出现或已变化的详情页补齐。旧服务器、原始数据库没有被修改。
- 原始归档有 1,020 篇含中文正文；去除网页订阅推广等段落后，公开阅读数据有 1,018 篇同时含中英文正文。其余正文保持在归档中。
- 这是网页可见内容迁移，不是服务器原始数据库的完整备份。57 篇记录中旧站没有展示的原始字段不能从网页取得，具体标记在 `migration_missing_fields`。
- 已在 GitHub Pages 上线： https://viccool6.github.io/ai-news-public/ 。首次发布没有采集或调用模型。
- 采集方式已同步本机原项目：北京时间每日 06:00、22:00 自动运行，每次回看 18 小时、每个信源最多 3 条；摘要使用 deepseek-v4-flash，4–5 分完整正文使用 deepseek-v4-pro 翻译。

## 首次上线（不需要云服务器）

1. 将本文件所在目录的**内容**上传到新仓库根目录。`index.html` 和 `README.md` 应在根目录，`.github/workflows/publish.yml` 也要上传。不要将 ZIP 文件当作网站上传。
2. 在新仓库的 Settings → Pages 中，把 Source 设为 **GitHub Actions**。
3. 打开 Actions → **Build and publish news site** → Run workflow。首次保持采集选项不勾选，运行 `main`。
4. 等待发布成功后，从 Settings → Pages 的 Visit site 打开。默认地址将是 `https://viccool6.github.io/ai-news-public/`；在发布完成前这个地址可能不能打开。

首次运行仅使用现有新闻构建并发布，不需要模型密钥，不触发采集。失败时先查看失败步骤日志；历史数据仍在仓库。

## 后续采集与更新

网站由 GitHub Pages 展示；采集任务由 GitHub Actions 执行。二者分开，所以浏览网站不会调用模型。

在 Settings → Secrets and variables → Actions 中设置：

| 类型 | 名称 | 内容 |
| --- | --- | --- |
| Secret | `AI_API_KEY` | 你自己的兼容模型 API 密钥 |
| Variable | `AI_BASE_URL` | 对应供应商的兼容 API 基础地址 |
| Variable | `AI_MODEL` | 对应供应商实际可用的模型名称 |
| Secret，可选 | `TRANSLATE_API_KEY` | 翻译专用密钥；不填则沿用 AI 密钥 |
| Variable，可选 | `TRANSLATE_BASE_URL` | 翻译基础地址；不填则沿用 AI 地址 |
| Variable，可选 | `TRANSLATE_MODEL` | 翻译模型；不填则沿用 AI 模型 |

不要把密钥写进代码、README、JSON、Issue 或聊天截图。模型配置必须与你自己的供应商匹配，模型调用可能产生费用。

配置后手动勾选采集选项试跑一次：恢复一次性 SQLite → 有上限地补抓旧失败文章 → 抓取最近 18 小时 → URL/标题去重 → 摘要打分 → 高分正文翻译 → 保存历史 → 构建 → 发布。采集脚本沿用原项目的 17 个信源配置（含 TechCrunch AI）。[2026 年 12 月 3 日首次云端采集](https://github.com/viccool6/ai-news-public/actions/runs/47139031888)共抓取 25 条，去重后新增 23 篇，全部成功生成 AI 摘要与评分，高分正文翻译 2 篇成功、0 篇失败，发布后共 2,728 篇新闻、1,020 篇中英正文。原有 2,705 篇的 URL、标题、摘要和中英正文比对保持不变。

首轮新增新闻中，6 篇取得完整正文，13 篇仅摘要级，4 篇正文提取失败后保留 RSS 摘要；均沿用原项目的回退规则。单个信源或模型失败可能降级，需查看日志中的新增、正文提取和翻译状态，不能只以绿色勾判断数据质量。

定时触发已设置为 UTC `0 14,22 * * *`，对应北京时间每日 22:00、次日 06:00；每次自动采集、去重、摘要评分、翻译高分正文、提交历史数据并重新发布。也可手动运行：勾选采集才会调用模型，不勾选则只发布现有新闻。公共仓库的定时任务可能延迟，长期无活动也可能被 GitHub 停用，不应当作精确计时服务。

模型密钥仅存于 GitHub Actions Secrets；模型地址、名称、JSON 输出模式、超时和重试等沿用原项目，并保存为仓库 Variables。未连接旧站或服务器，也不使用原始数据库；每次任务仅从本仓库归档恢复临时数据库。

## 数据与发布边界

- `content/news-*.json`：持久化归档；每 500 个 ID 分文件，保留已知正文及翻译。
- `topics.html`、`assets/topic-glass.*`：已确认的独立主题页面，所有站内链接适配 GitHub Pages 仓库子目录。
- `topics-data.json`：构建时从新闻目录计算的主题数量，随新闻更新。
- `catalog.json`：轻量新闻目录。页面首次载入先读它；搜索正文时才加载正文分块。
- `data/articles-*.json`：公开阅读数据，每 250 个 ID 分文件。
- `collector/`：采集程序、信源与评分规则；运行时数据库在被忽略的 `collector/data/` 中。
- `tools/`：恢复、归档、构建、完整性检查、发布包工具。
- `.cache/pages/`：唯一发布产物，只含网页、样式、图片和公开新闻 JSON。源码、采集配置和归档在公开仓库中仍可被任何人读取。
- 不含旧站登录密码、服务器 SSH 信息、`.env`、模型密钥、原站数据库或本地字体文件。

## 本地预览

需要 Python 3.12。以下命令在项目根目录执行：

```sh
python -m pip install -r collector/requirements.txt
python tools/build_site.py
python tools/check_site.py
python tools/make_pages_bundle.py
python tools/preview_site.py
```

浏览器访问 `http://127.0.0.1:8766/`。不要双击 HTML 使用 `file://`，否则 JSON 请求会受浏览器限制。Hash 路由支持 GitHub Pages 仓库子目录和文章直达刷新。

### 采集运行数据库

`python tools/content_store.py restore` 仅在 `collector/data/news.db` 不存在时运行；它拒绝覆盖已有数据库。`snapshot` 在采集后将数据写回归档，并拒绝丢失旧 ID 或改变旧 ID 对应 URL。不要在未知数据库上使用采集器的 `--reset` 参数。

## 字体和文章展示

汉字与全角标点优先查找本机 `SF Pro SC`，西文优先查找 `SF Pro Display`；找不到时回退系统中文/无衬线字体。不向访客分发字体安装包，未安装相关字体的设备会有所差异。

已取得的正文不再因评分低而隐藏：低分新闻提供可展开的来源正文，高分新闻保持正文阅读；不完整内容明确标为原文摘录。自动中文翻译仍优先覆盖成功获取完整正文、AI 评分为 4–5 分的新闻。支持中英对照、只看中文、字号、复制链接和摘要。已接入确认的无投影流体玻璃主题页，标签置于球体内；点击可筛选，并尊重系统“减少动态效果”设置。

网站暂沿用原名；改名可修改 `site.json` 后重新构建。历史内容与新闻事实来自既有归档，重要数字请回到原文核验。

## 参考文档

- [GitHub 上传文件说明](https://docs.github.com/en/repositories/working-with-files/managing-files/adding-a-file-to-a-repository)
- [GitHub Pages 发布源设置](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
- [手动运行 GitHub Actions](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow)

## 正文获取与失败恢复

- 采集依赖固定为 `googlenewsdecoder==0.1.7` 与 `selectolax==0.4.11`，已在 GitHub Runner 验证；构建前执行 `tools/preflight_collection.py`，依赖损坏会明确失败，避免所有 Google 新闻静默降级。
- 中转链接解析后、网站重定向后，分别再次检查发布者黑名单和播客、视频、newsletter 等内容类型；拦截发生在 AI 摘要和翻译之前。被排除的既有记录保留在归档中，不进入公开目录。
- 每轮先从本仓库归档恢复临时数据库，再由 `tools/retry_content.py --limit 20` 补抓至多 20 篇未完成正文。每篇最多自动尝试 3 次，普通失败至少间隔 1、3、7 天；403/429 至少间隔 7 天，不使用代理轮换或绕过付费墙。队列状态保存在 `content/retry-state.json`，摘要报告写入 Actions 运行摘要。
- 补抓保留原来的文章 ID 和 `url`；解析出的媒体地址单独保存在 `canonical_url`，供阅读原文和后续去重使用。原有完整正文、已成功生成的摘要评分与已有译文不被补抓覆盖。
- 归档保留 `fetch_error`、`link_resolver` 和模型名称，公开页面的数据不包含内部错误文本或模型密钥。
- `python -m unittest discover -s tests -v` 验证过滤、补抓、退避和历史映射保护，GitHub Actions 每次运行都会执行。

### 首轮优化验证

[首轮补抓与发布运行](https://github.com/viccool6/ai-news-public/actions/runs/47146159572)尝试 20 篇，恢复完整正文 6 篇，过滤播客与 newsletter 各 1 篇；其余记录保留摘要并进入退避队列。随后新增 6 篇新闻，公开目录为 2,732 篇，归档保留 2,734 个 ID，中英正文 1,024 篇。优化前 2,728 个 ID、原始 URL、已有完整正文和译文均通过比对。桌面及 390px 手机模拟验证了低分正文展开、键盘操作、目录跳转、中英切换和主题链接。

## 首页、搜索和更新时间

- 首次打开只读取 `home.json` 的最新 20 篇新闻和头条；进入全部情报时才载入历史目录。
- 搜索先呈现标题、摘要和元信息结果，后台 Worker 使用独立的正文检索数据补充全文命中；支持英文、中文和多关键词，保持原来的子串匹配及排序权重。搜索不再加载文章详情分块。网络失败时保留可用结果，重新提交同一查询可以重试。检索数据按内容指纹缓存。
- 每个信源先检查最多 `max(30, --max-items × 10)` 条候选，去重、解析、过滤后，再按每个信源最多 3 篇有效新增控制模型处理；重复新闻和被过滤内容不占用这 3 篇额度。
- 文章日期、更新时间和日期筛选统一使用北京时间。`collection-status.json` 记录真实采集完成时间和每个信源的有效新增；重新构建网站不会推进采集时间。无新增但成功检查信源时更新检查时间，全部信源失败时保留上次成功时间并让任务明确失败。

本轮加载优化实测：首页新闻数据由约 4.86MB 原始数据（约 1.73MB gzip）降为约 39.6KB（约 14.3KB gzip）；同批全文检索数据约 6.72MB gzip，原文章详情分块约 8.89MB gzip。浏览器验证了结果先显示、全文补充、英文/中文/多词匹配一致性、同词重试、键盘焦点保留及移动端布局。

[去重后限额实跑](https://github.com/viccool6/ai-news-public/actions/runs/47255022466)检查 118 条候选，获得 24 篇有效新增；各信源有效新增均为 0–3 篇。另有 1 条内容被过滤、1 条 AI 输出格式错误按规则回退，页脚如实显示内容获取受限状态。采集完成时间为北京时间 2026-12-04 11:01，之后纯发布不改变该时间。

## 按篇阅读与内容状态

- 新版详情页仅请求 `articles/<id>.json`，无需载入包含 250 篇新闻的旧分块，也不为打开详情加载完整历史目录。相同会话复用已读取的单篇数据，失败后可以直接重试。既有文章 ID 和分享链接保持不变。
- `data/articles-*.json` 暂时保留，用于兼容缓存中的旧版页面；搜索继续使用独立检索分片。
- 首页头条、新闻列表和详情统一显示“有正文”“原文摘录”“仅摘要”，状态根据公开数据中实际可读内容生成，独立于重要性评分。提取成功但正文被清理为空的记录仍标为仅摘要。
- 新生成的摘要记录输入依据（已获取正文、原文片段、来源摘要）；历史摘要不根据后来补抓到的正文倒推依据，避免把旧 RSS 摘要误标为全文摘要。可确认依据时在详情摘要区显示，旧记录保持中性提示。
- 阅读状态与新摘要依据覆盖存储、归档和构建检查。全部单篇文件与兼容分块逐条核对，避免正文、译文或 ID 丢失。
