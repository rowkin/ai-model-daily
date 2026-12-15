/**
 * 文本清洗、版本变更提取与模型优劣/Token指标对齐分析器。
 * 保证所有分析字段均有真实信源支撑，禁止编造未发布数据。
 */

export function toBeijingDateString(isoOrDate) {
  const date = isoOrDate ? new Date(isoOrDate) : new Date();
  if (Number.isNaN(date.getTime())) {
    return toBeijingDateString(new Date());
  }
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  return formatter.format(date);
}

/**
 * 判断 YYYY-MM-DD 是否处于参考日期近 N 天内（用于控制 dist/daily 构建包体积）
 */
export function isWithinRecentDays(dateStr, days = 90, referenceDateStr = null) {
  const target = new Date(`${dateStr}T00:00:00Z`);
  const ref = referenceDateStr ? new Date(`${referenceDateStr}T00:00:00Z`) : new Date();
  if (Number.isNaN(target.getTime()) || Number.isNaN(ref.getTime())) return false;
  const diffDays = (ref.getTime() - target.getTime()) / 86400000;
  return diffDays <= days;
}

/**
 * 将 YYYY-MM-DD 转换为 ISO 周维度信息（周报聚合用）
 */
export function getIsoWeekInfo(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const dayNum = utcDate.getUTCDay() || 7;
  const monday = new Date(utcDate);
  monday.setUTCDate(utcDate.getUTCDate() - dayNum + 1);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);

  const thursday = new Date(utcDate);
  thursday.setUTCDate(utcDate.getUTCDate() + 4 - dayNum);
  const isoYear = thursday.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const weekNo = Math.ceil(((thursday - yearStart) / 86400000 + 1) / 7);

  const fmt = (dt) => dt.toISOString().slice(0, 10);
  const weekKey = `${isoYear}-W${String(weekNo).padStart(2, '0')}`;
  const weekStart = fmt(monday);
  const weekEnd = fmt(sunday);
  return {
    weekKey,
    weekStart,
    weekEnd,
    label: `${isoYear} 第${String(weekNo).padStart(2, '0')}周 (${weekStart.slice(5)} ~ ${weekEnd.slice(5)})`
  };
}

export function stripMarkdownAndHtml(raw = '') {
  return String(raw)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/`{1,3}([^`]+)`{1,3}/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

export function extractHighlightsFromNotes(rawBody = '', maxItems = 5) {
  const cleaned = stripMarkdownAndHtml(rawBody);
  if (!cleaned) return [];

  const lines = cleaned
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => !/^#{1,6}\s+/.test(line))
    .map((line) => line.replace(/^[-*•\d.\s]+/, '').trim())
    .filter(
      (line) =>
        line.length >= 12 &&
        !/full changelog/i.test(line) &&
        !/^https?:\/\/\S+$/i.test(line)
    );

  const unique = [];
  for (const line of lines) {
    const normalized = line.slice(0, 180);
    if (!unique.some((existing) => existing === normalized)) {
      unique.push(normalized);
    }
    if (unique.length >= maxItems) break;
  }

  if (unique.length === 0 && cleaned.length >= 12 && !/full changelog/i.test(cleaned)) {
    unique.push(cleaned.slice(0, 180));
  }
  return unique;
}

export function inferDomesticCategory(modelId = '', fallbackCategory, fallbackLabel) {
  const lower = modelId.toLowerCase();
  if (lower.includes('coder') || lower.includes('code')) {
    return { category: 'domestic-coding', categoryLabel: '国内 · 代码与 Agent 专用' };
  }
  if (lower.includes('vl') || lower.includes('omni') || lower.includes('wan') || lower.includes('audio') || lower.includes('image') || lower.includes('video')) {
    return { category: 'domestic-multimodal', categoryLabel: '国内 · 多模态 (视觉/视频/语音)' };
  }
  return { category: fallbackCategory, categoryLabel: fallbackLabel };
}

export function detectChangeType(version = '', body = '') {
  const text = `${version} ${body}`.toLowerCase();
  if (text.includes('pricing') || text.includes('cache') || text.includes('cost')) return 'pricing';
  if (/\bv?\d+\.0\.0\b/.test(version) || text.includes('introducing') || text.includes('major')) return 'major';
  if (text.includes('feat') || text.includes('add') || text.includes('support') || text.includes('new')) return 'feature';
  return 'patch';
}

export function parseRssItems(xmlText = '') {
  const items = [];
  const itemMatches = xmlText.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) || [];
  for (const block of itemMatches) {
    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const linkHrefMatch = block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
    const linkTextMatch = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
    const dateMatch = block.match(/<(pubDate|published|updated)[^>]*>([\s\S]*?)<\/\1>/i);
    const descMatch = block.match(/<(description|summary|content)[^>]*>([\s\S]*?)<\/\1>/i);

    const title = stripMarkdownAndHtml(titleMatch?.[1] || '');
    const url = (linkHrefMatch?.[1] || stripMarkdownAndHtml(linkTextMatch?.[1] || '')).trim();
    const publishedAt = (dateMatch?.[2] || '').trim();
    const summary = stripMarkdownAndHtml(descMatch?.[2] || '').slice(0, 320);

    if (title && url) {
      items.push({ title, url, publishedAt, summary });
    }
  }
  return items;
}

/**
 * 可选：若配置了 AI_API_KEY，则基于真实抓取的官方原文生成精炼中文摘要与代际影响；
 * 若未配置或请求失败，则自动回退为确定性结构化摘要，确保 CI 每日任务 100% 稳定。
 */
export async function summarizeWithAiIfAvailable(entry) {
  const apiKey = process.env.AI_API_KEY;
  if (!apiKey) return entry;

  const baseUrl = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = process.env.AI_MODEL || 'gpt-4o-mini';

  try {
    const prompt = [
      '你是资深产研效能架构师。请严格根据以下官方原始更新内容，输出 JSON（不要 markdown 代码块），包含:',
      '1. summaryZh: 一句话中文核心升级摘要(<=60字)',
      '2. highlightsZh: 2-4条中文升级要点数组(每条<=45字，禁止编造原文没有的内容)',
      '3. tokenImpactZh: 1句话说明对产研 Token 消耗或上下文/返工率的影响(<=60字)',
      '',
      `工具/模型: ${entry.toolName}`,
      `版本/标题: ${entry.version}`,
      `原文摘要: ${(entry.rawExcerpt || '').slice(0, 1200)}`
    ].join('\n');

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [{ role: 'user', content: prompt }]
      }),
      signal: AbortSignal.timeout(15000)
    });

    if (!res.ok) return entry;
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content?.trim();
    if (!content) return entry;

    const jsonText = content.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(jsonText);
    return {
      ...entry,
      summary: parsed.summaryZh || entry.summary,
      highlights: Array.isArray(parsed.highlightsZh) && parsed.highlightsZh.length > 0 ? parsed.highlightsZh : entry.highlights,
      tokenImpact: parsed.tokenImpactZh || entry.tokenImpact,
      aiSummarized: true
    };
  } catch {
    return entry;
  }
}

/**
 * 使用 Artificial Analysis v2 API 返回的模型列表自动校准本地模型目录的智力分、实测吞吐与单价。
 */
export function calibrateCatalogWithArtificialAnalysis(catalog, aaModels = []) {
  if (!catalog || !Array.isArray(catalog.models) || !Array.isArray(aaModels) || aaModels.length === 0) {
    return { catalog, matchedCount: 0 };
  }

  let matchedCount = 0;
  const normalize = (s = '') => s.toLowerCase().replace(/[^a-z0-9]/g, '');

  const updatedModels = catalog.models.map((model) => {
    const targetTokens = normalize(model.name.split('(')[0]);
    const match = aaModels.find((aa) => {
      const aaNorm = normalize(aa.name || aa.slug || '');
      return aaNorm && (targetTokens.includes(aaNorm) || aaNorm.includes(targetTokens));
    });

    if (!match) return model;
    matchedCount += 1;

    const intel = match.evaluations?.artificial_analysis_intelligence_index;
    const coding = match.evaluations?.artificial_analysis_coding_index;
    const tps = match.performance_v3?.mean_output_tokens_per_second;
    const inPrice = match.pricing?.price_1m_input_tokens;
    const outPrice = match.pricing?.price_1m_output_tokens;

    return {
      ...model,
      metrics: {
        ...model.metrics,
        tps: typeof tps === 'number' && tps > 0 ? Math.round(tps) : model.metrics.tps,
        intelligenceIndex: typeof intel === 'number' ? Number(intel.toFixed(1)) : model.metrics.intelligenceIndex,
        codingIndex: typeof coding === 'number' ? Number(coding.toFixed(1)) : model.metrics.codingIndex,
        aaCalibratedAt: new Date().toISOString().slice(0, 10)
      },
      pricing:
        model.pricing.currency === 'USD' && typeof inPrice === 'number' && inPrice > 0 && typeof outPrice === 'number' && outPrice > 0
          ? {
              ...model.pricing,
              inputPer1M: inPrice,
              outputPer1M: outPrice
            }
          : model.pricing
    };
  });

  return {
    catalog: {
      ...catalog,
      updatedAt: new Date().toISOString().slice(0, 10),
      models: updatedModels
    },
    matchedCount
  };
}
