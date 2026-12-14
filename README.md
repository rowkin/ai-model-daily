# AI 模型咨询日报 (`ai-model-daily`)

面向产研团队的 **AI 模型升级日报与 Token 效能评估平台**，按天聚合主流大模型与核心研发工具（OpenAI Codex CLI、Google Gemini CLI、Anthropic Claude Code 及国内通用推理/代码/多模态模型）的官方升级动态、代际优劣对比与业务 Case 量化指标。

## 核心能力

- **按天聚合日报 & 历史归档**：每日自动从 GitHub Releases、官方博客 RSS 与 HuggingFace 官方组织抓取最新升级，支持按日期切换与按工具/模型过滤。
- **产研三大核心工具专栏**：重点追踪 `OpenAI Codex`、`Google Gemini / Gemini CLI`、`Anthropic Claude Code` 的版本变更、上下文窗口、工具调用与沙箱能力演进。
- **国内模型按类型矩阵**：按「通用推理与对话」「代码与 Agent 专用」「多模态（视觉/视频/语音）」分类呈现 DeepSeek、Qwen、Doubao/Seed、GLM、Kimi、MiniMax、Kling 等模型。
- **代际优劣与标准衡量指标**：每条升级拆解「升级内容」与「相比上一代优劣」，并结合 Token 消耗、Prompt Caching 命中率、思考 Token 膨胀倍率与 Pass@1 一次通过率提供可计算的标准指标。
- **业务 Case Token 计算器**：内置大型仓库重构、日常 CRUD+TDD、疑难 Bug 排查、前端多模态生成、企业 RAG 问答 5 类产研真实 Case，支持自定义每日任务量即时测算月度成本与单任务有效成本。
- **信源强溯源**：每条动态强制标注信源类型（GitHub Release / 官方文档 / 官方博客 / HuggingFace 官方组织）与原文直达链接，杜绝无依据聚合。

## 运行环境与命令

- **运行时**：Node.js 22+（零外部 npm 运行时依赖）
- **常用命令**：

```bash
npm run crawl   # 从权威信源抓取最新模型/工具升级并生成当日日报
npm test        # 运行单元测试
npm run build   # 构建静态站点至 dist/
npm run deploy  # 部署至 Cloudflare Pages
```

## 每日定时任务与配置项

通过 `.github/workflows/daily-crawl.yml` 在每天 UTC 22:00（北京时间次日 06:00）自动执行抓取、校验、构建、提交归档并部署至 Cloudflare Pages。

环境变量与 GitHub Secrets 配置说明（见 `.env.example`）：

- `ARTIFICIAL_ANALYSIS_API_KEY`（可选推荐）：Artificial Analysis 官方 v2 Data API 密钥，配置后每日自动校准主流模型的 Intelligence Index、Coding Index、实测 TPS 与美元单价。
- `NOTIFY_WEBHOOK_URL`（可选）：飞书 / 企业微信 / 钉钉 / Slack Webhook 地址，发现新发布动态时第一时间推送提醒。
- `CLOUDFLARE_API_TOKEN` & `CLOUDFLARE_ACCOUNT_ID`：用于 GitHub Actions 自动部署至 Cloudflare Pages。
- `AI_API_KEY` / `AI_BASE_URL` / `AI_MODEL`（可选）：用于英文 Release Notes 自动精炼中文摘要。
