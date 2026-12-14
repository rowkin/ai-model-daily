import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GITHUB_RELEASE_SOURCES,
  OFFICIAL_RSS_SOURCES,
  HUGGINGFACE_ORG_SOURCES
} from './sources.mjs';
import {
  toBeijingDateString,
  getIsoWeekInfo,
  extractHighlightsFromNotes,
  inferDomesticCategory,
  detectChangeType,
  parseRssItems,
  summarizeWithAiIfAvailable,
  calibrateCatalogWithArtificialAnalysis
} from './analyzer.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const DAILY_DIR = path.join(DATA_DIR, 'daily');
const WEEKLY_DIR = path.join(DATA_DIR, 'weekly');
const MONTHLY_DIR = path.join(DATA_DIR, 'monthly');
const CATALOG_PATH = path.join(DATA_DIR, 'models-catalog.json');
const INDEX_PATH = path.join(DATA_DIR, 'index.json');
const LATEST_NEW_PATH = path.join(DATA_DIR, 'latest-new.json');
const IDE_FOCUS_PATH = path.join(DATA_DIR, 'ide-focus.json');
const AA_BENCHMARKS_PATH = path.join(DATA_DIR, 'aa-benchmarks.json');

const USER_AGENT = '79team-ai-model-daily/1.0 (+https://github.com/rowkin/ai-model-daily)';

async function fetchJson(url, extraHeaders = {}) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
      ...extraHeaders
    },
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return res.json();
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*'
    },
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return res.text();
}

function buildCatalogMap(catalog) {
  const map = new Map();
  for (const model of catalog.models || []) {
    map.set(model.id, model);
  }
  return map;
}

function createGithubHeaders() {
  const headers = { Accept: 'application/vnd.github+json' };
  const token = process.env.GH_PAT || process.env.GITHUB_TOKEN;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function crawlGithubReleases(catalogMap, sourceHealth) {
  const entries = [];
  const ghHeaders = createGithubHeaders();

  for (const src of GITHUB_RELEASE_SOURCES) {
    try {
      const releases = await fetchJson(
        `https://api.github.com/repos/${src.repo}/releases?per_page=5`,
        ghHeaders
      );
      let count = 0;

      for (const rel of releases) {
        if (rel.draft) continue;
        const publishedAt = rel.published_at || rel.created_at;
        if (!publishedAt) continue;

        const date = toBeijingDateString(publishedAt);
        const version = rel.tag_name || rel.name || 'latest';
        const body = rel.body || '';
        const highlights = extractHighlightsFromNotes(body, 4);
        const catalogModel = catalogMap.get(src.catalogModelId);

        const rawEntry = {
          id: `gh-${src.id}-${version}`.replace(/[^a-zA-Z0-9_-]/g, '-'),
          date,
          publishedAt,
          toolName: src.toolName,
          vendor: src.vendor,
          region: src.region,
          category: src.category,
          categoryLabel: src.categoryLabel,
          spotlight: src.spotlight,
          version,
          title: rel.name && rel.name !== version ? `${src.toolName} ${version} (${rel.name})` : `${src.toolName} ${version} 发布`,
          changeType: detectChangeType(version, body),
          summary: highlights[0] || `${src.toolName} 发布 ${version} 官方版本更新。`,
          highlights: highlights.length > 0 ? highlights : [`发布官方版本 ${version}，详见 GitHub Release 说明。`],
          rawExcerpt: body.slice(0, 1500),
          previousGen: catalogModel?.previousGen || src.previousGen,
          vsPrevious: catalogModel?.vsPrevious || null,
          metrics: catalogModel?.metrics || null,
          pricing: catalogModel?.pricing || null,
          contextWindow: catalogModel?.contextWindow || null,
          tokenImpact: catalogModel
            ? `基准 ${catalogModel.pricing.currency === 'USD' ? '$' : '¥'}${catalogModel.pricing.inputPer1M}/1M 输入，Pass@1 约 ${Math.round(catalogModel.metrics.passAt1 * 100)}%`
            : '请结合具体调用上下文长度与缓存命中率评估。',
          sourceType: 'github_release',
          sourceName: `GitHub · ${src.repo}`,
          sourceUrl: rel.html_url,
          catalogModelId: src.catalogModelId,
          verified: true
        };

        entries.push(await summarizeWithAiIfAvailable(rawEntry));
        count += 1;
      }

      sourceHealth.push({
        id: src.id,
        label: `${src.toolName} (${src.repo})`,
        type: 'GitHub Releases',
        status: 'ok',
        itemCount: count,
        url: `https://github.com/${src.repo}/releases`
      });
    } catch (err) {
      sourceHealth.push({
        id: src.id,
        label: `${src.toolName} (${src.repo})`,
        type: 'GitHub Releases',
        status: 'error',
        error: err.message,
        itemCount: 0,
        url: `https://github.com/${src.repo}/releases`
      });
    }
  }

  return entries;
}

async function crawlOfficialRss(sourceHealth) {
  const entries = [];

  for (const src of OFFICIAL_RSS_SOURCES) {
    try {
      const xml = await fetchText(src.url);
      const items = parseRssItems(xml);
      let count = 0;

      for (const item of items) {
        const haystack = `${item.title} ${item.summary}`.toLowerCase();
        const matched = src.keywords.some((kw) => haystack.includes(kw));
        if (!matched) continue;

        const date = toBeijingDateString(item.publishedAt || new Date());
        entries.push({
          id: `rss-${src.id}-${Buffer.from(item.url).toString('base64url').slice(0, 18)}`,
          date,
          publishedAt: item.publishedAt || new Date().toISOString(),
          toolName: src.vendor,
          vendor: src.vendor,
          region: src.region,
          category: src.category,
          categoryLabel: src.categoryLabel,
          ideTag: src.ideTag || null,
          spotlight: src.ideTag === 'antigravity' || haystack.includes('codex') || haystack.includes('gemini') || haystack.includes('claude') || haystack.includes('gpt-6'),
          version: src.ideTag === 'antigravity' ? 'Antigravity Blog' : 'Official Post',
          title: item.title,
          changeType: detectChangeType(item.title, item.summary),
          summary: item.summary || item.title,
          highlights: extractHighlightsFromNotes(item.summary || item.title, 3),
          previousGen: '上一代官方版本',
          vsPrevious: null,
          metrics: null,
          pricing: null,
          contextWindow: null,
          tokenImpact: '官方公告发布，建议点击原文核对新模型能力与 IDE 适配细节。',
          sourceType: 'official_blog',
          sourceName: src.sourceName,
          sourceUrl: item.url,
          verified: true
        });
        count += 1;
        if (count >= 12) break;
      }

      sourceHealth.push({
        id: src.id,
        label: src.sourceName,
        type: 'Official RSS',
        status: 'ok',
        itemCount: count,
        url: src.url
      });
    } catch (err) {
      sourceHealth.push({
        id: src.id,
        label: src.sourceName,
        type: 'Official RSS',
        status: 'error',
        error: err.message,
        itemCount: 0,
        url: src.url
      });
    }
  }

  return entries;
}

async function crawlHuggingFaceOrgs(catalogMap, sourceHealth) {
  const entries = [];

  for (const src of HUGGINGFACE_ORG_SOURCES) {
    try {
      const models = await fetchJson(
        `https://huggingface.co/api/models?author=${encodeURIComponent(src.org)}&sort=lastModified&direction=-1&limit=4`
      );
      let count = 0;

      for (const m of models) {
        if (!m.id || !m.lastModified) continue;
        const date = toBeijingDateString(m.lastModified);
        const shortName = m.id.split('/')[1] || m.id;
        const cat = inferDomesticCategory(shortName, src.defaultCategory, src.defaultCategoryLabel);
        const catalogModel = catalogMap.get(src.catalogModelId);
        const tags = (m.tags || []).filter((t) => !t.startsWith('region:') && !t.startsWith('license:')).slice(0, 4);

        entries.push({
          id: `hf-${m.id}`.replace(/[^a-zA-Z0-9_-]/g, '-'),
          date,
          publishedAt: m.lastModified,
          toolName: shortName,
          vendor: src.vendor,
          region: src.region,
          category: cat.category,
          categoryLabel: cat.categoryLabel,
          spotlight: false,
          version: m.pipeline_tag || 'Model Release',
          title: `${shortName} 官方权重 / Model Card 更新`,
          changeType: 'feature',
          summary: `${src.vendor} 在 HuggingFace 官方组织 (${src.org}) 更新了 ${shortName}，下载量 ${m.downloads ?? 0}，标签：${tags.join(' / ') || 'LLM'}。`,
          highlights: [
            `官方开源仓库：${m.id}`,
            `任务类型：${m.pipeline_tag || 'text-generation'} · 累计下载 ${m.downloads ?? 0} · 点赞 ${m.likes ?? 0}`,
            tags.length > 0 ? `核心特性标签：${tags.join(', ')}` : '支持开源权重下载与私有化推理部署'
          ],
          previousGen: catalogModel?.previousGen || '上一代同系列开源权重',
          vsPrevious: catalogModel?.vsPrevious || null,
          metrics: catalogModel?.metrics || null,
          pricing: catalogModel?.pricing || null,
          contextWindow: catalogModel?.contextWindow || null,
          tokenImpact: catalogModel
            ? `参考同系 API 单价：¥${catalogModel.pricing.inputPer1M}/1M 输入，支持私有化部署控本`
            : '开源权重可私有化部署，边际 Token 成本取决于并发 GPU 利用率。',
          sourceType: 'huggingface_org',
          sourceName: `HuggingFace · ${src.org}`,
          sourceUrl: `https://huggingface.co/${m.id}`,
          catalogModelId: src.catalogModelId,
          verified: true
        });
        count += 1;
      }

      sourceHealth.push({
        id: src.id,
        label: `HuggingFace (${src.org})`,
        type: 'HuggingFace Official Org',
        status: 'ok',
        itemCount: count,
        url: `https://huggingface.co/${src.org}`
      });
    } catch (err) {
      sourceHealth.push({
        id: src.id,
        label: `HuggingFace (${src.org})`,
        type: 'HuggingFace Official Org',
        status: 'error',
        error: err.message,
        itemCount: 0,
        url: `https://huggingface.co/${src.org}`
      });
    }
  }

  return entries;
}

async function crawlOpenRouterModels(sourceHealth) {
  const entries = [];
  const vendorRules = [
    { prefix: 'openai/', vendor: 'OpenAI', region: 'global', category: 'coding-agent', categoryLabel: '产研编码工具', spotlight: true },
    { prefix: 'anthropic/', vendor: 'Anthropic', region: 'global', category: 'coding-agent', categoryLabel: '产研编码工具', spotlight: true },
    { prefix: 'google/', vendor: 'Google', region: 'global', category: 'coding-agent', categoryLabel: '产研编码工具', spotlight: true },
    { prefix: 'deepseek/', vendor: '深度求索 DeepSeek', region: 'domestic', category: 'domestic-reasoning', categoryLabel: '国内 · 通用推理与对话', spotlight: false },
    { prefix: 'qwen/', vendor: '阿里云 通义千问', region: 'domestic', category: 'domestic-reasoning', categoryLabel: '国内 · 通用推理与对话', spotlight: false },
    { prefix: 'z-ai/', vendor: '智谱 AI', region: 'domestic', category: 'domestic-reasoning', categoryLabel: '国内 · 通用推理与对话', spotlight: false },
    { prefix: 'minimax/', vendor: 'MiniMax', region: 'domestic', category: 'domestic-reasoning', categoryLabel: '国内 · 通用推理与对话', spotlight: false },
    { prefix: 'moonshotai/', vendor: '月之暗面 Moonshot', region: 'domestic', category: 'domestic-reasoning', categoryLabel: '国内 · 通用推理与对话', spotlight: false },
    { prefix: 'stepfun/', vendor: '阶跃星辰 StepFun', region: 'domestic', category: 'domestic-reasoning', categoryLabel: '国内 · 通用推理与对话', spotlight: false },
    { prefix: 'xiaomi/', vendor: '小米大模型', region: 'domestic', category: 'domestic-reasoning', categoryLabel: '国内 · 通用推理与对话', spotlight: false }
  ];

  try {
    const data = await fetchJson('https://openrouter.ai/api/v1/models');
    const rawModels = (data.data || [])
      .filter((m) => m.id && m.created && !/:(batch|free|tee|extended)$/i.test(m.id) && !m.id.startsWith('~'))
      .sort((a, b) => (b.created || 0) - (a.created || 0));

    let count = 0;
    for (const m of rawModels) {
      const rule = vendorRules.find((r) => m.id.startsWith(r.prefix));
      if (!rule) continue;

      const publishedAt = new Date(m.created * 1000).toISOString();
      const date = toBeijingDateString(publishedAt);
      const in1M = +(Number(m.pricing?.prompt || 0) * 1e6).toFixed(3);
      const out1M = +(Number(m.pricing?.completion || 0) * 1e6).toFixed(3);
      const cache1M = +(Number(m.pricing?.input_cache_read || 0) * 1e6).toFixed(3);
      const ctxLabel = m.context_length >= 1000000 ? `${(m.context_length / 1000000).toFixed(2).replace(/\.00$/, '')}M` : `${Math.round((m.context_length || 0) / 1000)}K`;
      const cat = rule.region === 'domestic'
        ? inferDomesticCategory(m.id, rule.category, rule.categoryLabel)
        : { category: rule.category, categoryLabel: rule.categoryLabel };

      const highlights = extractHighlightsFromNotes(m.description || '', 3);
      entries.push({
        id: `or-${m.id}`.replace(/[^a-zA-Z0-9_-]/g, '-'),
        date,
        publishedAt,
        toolName: m.name || m.id,
        vendor: rule.vendor,
        region: rule.region,
        category: cat.category,
        categoryLabel: cat.categoryLabel,
        spotlight: rule.spotlight,
        version: `${ctxLabel} Context`,
        title: `${m.name || m.id} 上线发布`,
        changeType: 'major',
        summary: highlights[0] || `${rule.vendor} 发布新模型 ${m.name || m.id}，上下文窗口 ${ctxLabel}。`,
        highlights: highlights.length > 0 ? highlights : [`模型标识：${m.id}`, `上下文窗口：${ctxLabel}`],
        previousGen: '上一代同系列基座模型',
        vsPrevious: null,
        metrics: null,
        pricing: { currency: 'USD', inputPer1M: in1M, cachedInputPer1M: cache1M, outputPer1M: out1M },
        contextWindow: ctxLabel,
        tokenImpact: `实时 API 单价：输入 $${in1M}/1M${cache1M > 0 ? ` · 缓存 $${cache1M}/1M` : ''} · 输出 $${out1M}/1M`,
        sourceType: 'model_registry',
        sourceName: 'OpenRouter · Live Model Registry',
        sourceUrl: `https://openrouter.ai/${m.id}`,
        verified: true
      });
      count += 1;
      if (count >= 24) break;
    }

    sourceHealth.push({
      id: 'openrouter-models',
      label: 'OpenRouter Live Model Registry (GPT-6 / Gemini 4 / Claude 5.5 / 国产最新)',
      type: 'Live Model Registry',
      status: 'ok',
      itemCount: count,
      url: 'https://openrouter.ai/models'
    });
  } catch (err) {
    sourceHealth.push({
      id: 'openrouter-models',
      label: 'OpenRouter Live Model Registry',
      type: 'Live Model Registry',
      status: 'error',
      error: err.message,
      itemCount: 0,
      url: 'https://openrouter.ai/models'
    });
  }

  return entries;
}

async function crawlArtificialAnalysis(catalog, sourceHealth) {
  const apiKey = process.env.ARTIFICIAL_ANALYSIS_API_KEY;
  const endpoint = process.env.ARTIFICIAL_ANALYSIS_API_URL || 'https://artificialanalysis.ai/api/v2/language/models';

  if (!apiKey) {
    sourceHealth.push({
      id: 'artificial-analysis-v2',
      label: 'Artificial Analysis Official v2 API (待配置 ARTIFICIAL_ANALYSIS_API_KEY)',
      type: 'Official Benchmark API',
      status: 'unconfigured',
      itemCount: 0,
      url: 'https://artificialanalysis.ai/insights/api-access'
    });
    return catalog;
  }

  try {
    const payload = await fetchJson(endpoint, { 'x-api-key': apiKey });
    const aaModels = Array.isArray(payload?.data) ? payload.data : [];
    const { catalog: calibrated, matchedCount } = calibrateCatalogWithArtificialAnalysis(catalog, aaModels);

    if (matchedCount > 0) {
      await fs.writeFile(CATALOG_PATH, JSON.stringify(calibrated, null, 2));
    }

    const topBenchmarks = aaModels
      .filter((m) => typeof m.evaluations?.artificial_analysis_intelligence_index === 'number')
      .sort((a, b) => (b.evaluations.artificial_analysis_intelligence_index || 0) - (a.evaluations.artificial_analysis_intelligence_index || 0))
      .slice(0, 30)
      .map((m) => ({
        id: m.id,
        name: m.name,
        creator: m.model_creator?.name || '-',
        intelligenceIndex: m.evaluations?.artificial_analysis_intelligence_index ?? null,
        codingIndex: m.evaluations?.artificial_analysis_coding_index ?? null,
        tps: m.performance_v3?.mean_output_tokens_per_second ?? null,
        inputPer1M: m.pricing?.price_1m_input_tokens ?? null,
        outputPer1M: m.pricing?.price_1m_output_tokens ?? null
      }));

    await fs.writeFile(
      AA_BENCHMARKS_PATH,
      JSON.stringify({ updatedAt: new Date().toISOString(), total: aaModels.length, top: topBenchmarks }, null, 2)
    );

    sourceHealth.push({
      id: 'artificial-analysis-v2',
      label: `Artificial Analysis Official v2 API (已校准 ${matchedCount} 个目录模型)`,
      type: 'Official Benchmark API',
      status: 'ok',
      itemCount: aaModels.length,
      url: 'https://artificialanalysis.ai/models'
    });

    return calibrated;
  } catch (err) {
    sourceHealth.push({
      id: 'artificial-analysis-v2',
      label: 'Artificial Analysis Official v2 API',
      type: 'Official Benchmark API',
      status: 'error',
      error: err.message,
      itemCount: 0,
      url: 'https://artificialanalysis.ai/models'
    });
    return catalog;
  }
}

async function loadExistingDaily(date) {
  const filePath = path.join(DAILY_DIR, `${date}.json`);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed.items) ? parsed.items : [];
  } catch {
    return [];
  }
}

async function runCrawl() {
  await fs.mkdir(DAILY_DIR, { recursive: true });
  await fs.mkdir(WEEKLY_DIR, { recursive: true });
  await fs.mkdir(MONTHLY_DIR, { recursive: true });
  const catalogRaw = await fs.readFile(CATALOG_PATH, 'utf8');
  let catalog = JSON.parse(catalogRaw);
  const sourceHealth = [];

  catalog = await crawlArtificialAnalysis(catalog, sourceHealth);
  const catalogMap = buildCatalogMap(catalog);

  console.log('开始抓取权威信源 (GitHub Releases / 官方 RSS / HuggingFace / 实时模型榜)...');
  const [ghItems, rssItems, hfItems, orItems] = await Promise.all([
    crawlGithubReleases(catalogMap, sourceHealth),
    crawlOfficialRss(sourceHealth),
    crawlHuggingFaceOrgs(catalogMap, sourceHealth),
    crawlOpenRouterModels(sourceHealth)
  ]);

  const allFetched = [...ghItems, ...rssItems, ...hfItems, ...orItems];
  console.log(`抓取完成：GitHub ${ghItems.length} 条，官方 RSS ${rssItems.length} 条，HuggingFace ${hfItems.length} 条，实时模型榜 ${orItems.length} 条。`);

  // 按天聚合，并与历史归档合并去重
  const byDate = new Map();
  for (const item of allFetched) {
    if (!byDate.has(item.date)) {
      byDate.set(item.date, []);
    }
    byDate.get(item.date).push(item);
  }

  // 读取已有全部日期文件以保证历史归档完整
  const existingFiles = (await fs.readdir(DAILY_DIR)).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f));
  for (const file of existingFiles) {
    const date = file.replace('.json', '');
    if (!byDate.has(date)) {
      byDate.set(date, []);
    }
  }

  const indexDates = [];
  const weeklyBuckets = new Map();
  const monthlyBuckets = new Map();
  const newlyAddedItems = [];
  const sortedDates = [...byDate.keys()].sort((a, b) => b.localeCompare(a));

  for (const date of sortedDates) {
    const existingItems = await loadExistingDaily(date);
    const mergedMap = new Map();
    for (const oldItem of existingItems) {
      mergedMap.set(oldItem.id, oldItem);
    }
    for (const newItem of byDate.get(date)) {
      if (!mergedMap.has(newItem.id)) {
        newlyAddedItems.push(newItem);
      }
      mergedMap.set(newItem.id, newItem);
    }

    const items = [...mergedMap.values()].sort((a, b) => {
      if (Boolean(a.spotlight) !== Boolean(b.spotlight)) {
        return a.spotlight ? -1 : 1;
      }
      return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
    });

    if (items.length === 0) continue;

    await fs.writeFile(
      path.join(DAILY_DIR, `${date}.json`),
      JSON.stringify({ date, updatedAt: new Date().toISOString(), items }, null, 2)
    );

    const categories = [...new Set(items.map((i) => i.category))];
    indexDates.push({
      date,
      count: items.length,
      spotlightCount: items.filter((i) => i.spotlight).length,
      categories
    });

    const weekInfo = getIsoWeekInfo(date);
    if (!weeklyBuckets.has(weekInfo.weekKey)) {
      weeklyBuckets.set(weekInfo.weekKey, { ...weekInfo, items: [] });
    }
    weeklyBuckets.get(weekInfo.weekKey).items.push(...items);

    const monthKey = date.slice(0, 7);
    if (!monthlyBuckets.has(monthKey)) {
      const [yy, mm] = monthKey.split('-');
      monthlyBuckets.set(monthKey, { monthKey, label: `${yy}年${mm}月`, items: [] });
    }
    monthlyBuckets.get(monthKey).items.push(...items);
  }

  const indexWeeks = [];
  const sortedWeeks = [...weeklyBuckets.values()].sort((a, b) => b.weekKey.localeCompare(a.weekKey));
  for (const bucket of sortedWeeks) {
    const weekItems = bucket.items.sort((a, b) => {
      if (Boolean(a.spotlight) !== Boolean(b.spotlight)) {
        return a.spotlight ? -1 : 1;
      }
      return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
    });
    await fs.writeFile(
      path.join(WEEKLY_DIR, `${bucket.weekKey}.json`),
      JSON.stringify(
        {
          weekKey: bucket.weekKey,
          label: bucket.label,
          weekStart: bucket.weekStart,
          weekEnd: bucket.weekEnd,
          updatedAt: new Date().toISOString(),
          items: weekItems
        },
        null,
        2
      )
    );
    indexWeeks.push({
      weekKey: bucket.weekKey,
      label: bucket.label,
      weekStart: bucket.weekStart,
      weekEnd: bucket.weekEnd,
      count: weekItems.length,
      spotlightCount: weekItems.filter((i) => i.spotlight).length
    });
  }

  const indexMonths = [];
  const sortedMonths = [...monthlyBuckets.values()].sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  for (const bucket of sortedMonths) {
    const monthItems = bucket.items.sort((a, b) => {
      if (Boolean(a.spotlight) !== Boolean(b.spotlight)) {
        return a.spotlight ? -1 : 1;
      }
      return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
    });
    await fs.writeFile(
      path.join(MONTHLY_DIR, `${bucket.monthKey}.json`),
      JSON.stringify(
        {
          monthKey: bucket.monthKey,
          label: bucket.label,
          updatedAt: new Date().toISOString(),
          items: monthItems
        },
        null,
        2
      )
    );
    indexMonths.push({
      monthKey: bucket.monthKey,
      label: bucket.label,
      count: monthItems.length,
      spotlightCount: monthItems.filter((i) => i.spotlight).length
    });
  }

  await fs.writeFile(
    LATEST_NEW_PATH,
    JSON.stringify({ crawledAt: new Date().toISOString(), count: newlyAddedItems.length, items: newlyAddedItems }, null, 2)
  );

  // 生成 Antigravity & ChatGPT / Codex 业务 IDE 专区聚合数据
  const allArchiveItems = [...weeklyBuckets.values()].flatMap((b) => b.items);
  const dedupArchive = [...new Map(allArchiveItems.map((i) => [i.id, i])).values()].sort(
    (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
  );

  const antigravityUpdates = dedupArchive
    .filter(
      (i) =>
        i.ideTag === 'antigravity' ||
        /antigravity|gemini-4|gemini 4|claude.*5\.5|nano banana/i.test(`${i.id} ${i.title} ${i.toolName} ${i.sourceName}`)
    )
    .slice(0, 15);

  const chatgptCodexUpdates = dedupArchive
    .filter(
      (i) =>
        i.ideTag === 'chatgpt-codex' ||
        /codex|gpt-6|gpt-5|chatgpt|openai/i.test(`${i.id} ${i.title} ${i.toolName} ${i.sourceName}`)
    )
    .slice(0, 15);

  await fs.writeFile(
    IDE_FOCUS_PATH,
    JSON.stringify(
      {
        updatedAt: new Date().toISOString(),
        antigravity: {
          title: 'Google Antigravity IDE',
          blogUrl: 'https://antigravity.google/blog/',
          defaultModels: [
            { name: 'Gemini 4 Neon', role: 'Orchestrator 默认 · 速度与质量均衡', pricing: '$3.00 / $15.00 per 1M', catalogId: 'gemini-4-neon' },
            { name: 'Gemini 4 Carbon', role: '复杂推理旗舰 · 架构与疑难排查', pricing: '$4.00 / $20.00 per 1M', catalogId: 'gemini-4-carbon' },
            { name: 'Gemini 4 Hydrogen', role: '日常高速主力 · 低延迟高并发', pricing: '$1.50 / $7.50 per 1M', catalogId: 'gemini-4-hydrogen' },
            { name: 'Claude Opus 5.5', role: '长程 Heavy Agent · 复杂重构', pricing: '$4.00 / $20.00 per 1M', catalogId: 'claude-code-opus55' },
            { name: 'Claude Sonnet 5.5', role: '日常主力重构 · TDD 闭环', pricing: '$2.00 / $10.00 per 1M', catalogId: 'claude-code-sonnet55' }
          ],
          updates: antigravityUpdates
        },
        chatgptCodex: {
          title: 'ChatGPT / OpenAI Codex',
          blogUrl: 'https://openai.com/news/',
          defaultModels: [
            { name: 'GPT-6.3 Astra', role: 'Codex 默认旗舰 · 1.05M 上下文', pricing: '$8.00 / $40.00 per 1M', catalogId: 'gpt-63-astra' },
            { name: 'GPT-6.2 Astra / Pro', role: '重度推理与跨仓修复', pricing: '$8.00 / $40.00 per 1M', catalogId: 'gpt-63-astra' },
            { name: 'GPT-6.2 Sol', role: '高性价比日常编码主力', pricing: '$2.00 / $10.00 per 1M', catalogId: 'gpt-62-sol' },
            { name: 'GPT-6.1 Terra / Sol / Luna', role: '轻量快速补全与日常问答', pricing: 'OpenAI 推荐模型集', catalogId: 'gpt-62-sol' }
          ],
          updates: chatgptCodexUpdates
        }
      },
      null,
      2
    )
  );

  const indexData = {
    lastCrawlAt: new Date().toISOString(),
    latestDate: indexDates[0]?.date || toBeijingDateString(new Date()),
    latestWeek: indexWeeks[0]?.weekKey || null,
    latestMonth: indexMonths[0]?.monthKey || null,
    totalDays: indexDates.length,
    totalWeeks: indexWeeks.length,
    totalMonths: indexMonths.length,
    totalItems: indexDates.reduce((sum, d) => sum + d.count, 0),
    dates: indexDates,
    weekly: indexWeeks,
    monthly: indexMonths,
    sourceHealth
  };

  await fs.writeFile(INDEX_PATH, JSON.stringify(indexData, null, 2));
  console.log(`已更新 ${indexDates.length} 天归档、${indexWeeks.length} 周周报、${indexMonths.length} 月月报，新增 ${newlyAddedItems.length} 条。`);
}

runCrawl().catch((err) => {
  console.error('Crawl failed:', err);
  process.exit(1);
});
