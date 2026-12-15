import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toBeijingDateString,
  isWithinRecentDays,
  getIsoWeekInfo,
  extractHighlightsFromNotes,
  inferDomesticCategory,
  detectChangeType,
  parseRssItems,
  calibrateCatalogWithArtificialAnalysis
} from '../scripts/analyzer.mjs';

test('isWithinRecentDays filters dates older than 90 days', () => {
  assert.equal(isWithinRecentDays('2026-12-01', 90, '2026-12-15'), true);
  assert.equal(isWithinRecentDays('2026-09-16', 90, '2026-12-15'), true);
  assert.equal(isWithinRecentDays('2025-12-01', 90, '2026-12-15'), false);
});

test('getIsoWeekInfo computes ISO week key and Monday-Sunday bounds', () => {
  const info = getIsoWeekInfo('2026-12-14');
  assert.equal(info.weekKey, '2026-W51');
  assert.equal(info.weekStart, '2026-12-14');
  assert.equal(info.weekEnd, '2026-12-20');
});

test('toBeijingDateString converts UTC ISO timestamp to Asia/Shanghai YYYY-MM-DD', () => {
  assert.equal(toBeijingDateString('2026-12-14T20:30:00Z'), '2026-12-15');
  assert.equal(toBeijingDateString('2026-12-14T10:00:00Z'), '2026-12-14');
});

test('extractHighlightsFromNotes extracts clean bullet points without markdown clutter', () => {
  const md = `
  ## What's Changed
  - Added native **MCP server** support for sandboxed tools
  - Improved prompt caching hit rate by [15%](https://example.com)
  * **Full Changelog**: https://github.com/org/repo/compare/v1...v2
  `;
  const highlights = extractHighlightsFromNotes(md, 4);
  assert.equal(highlights.length, 2);
  assert.ok(highlights[0].includes('Added native MCP server'));
  assert.ok(highlights[1].includes('Improved prompt caching'));
});

test('inferDomesticCategory classifies coding and multimodal models accurately', () => {
  assert.equal(inferDomesticCategory('Qwen3-Coder-480B', 'domestic-reasoning', '推理').category, 'domestic-coding');
  assert.equal(inferDomesticCategory('Qwen2.5-VL-72B', 'domestic-reasoning', '推理').category, 'domestic-multimodal');
  assert.equal(inferDomesticCategory('DeepSeek-R1-0528', 'domestic-reasoning', '推理').category, 'domestic-reasoning');
});

test('detectChangeType identifies major, pricing, feature, and patch', () => {
  assert.equal(detectChangeType('v2.0.0', 'Release notes'), 'major');
  assert.equal(detectChangeType('v1.2.3', 'Reduced cached input pricing by 50%'), 'pricing');
  assert.equal(detectChangeType('v1.2.3', 'feat: support Gemini 2.5 Pro'), 'feature');
  assert.equal(detectChangeType('v1.2.4', 'fix minor typo'), 'patch');
});

test('parseRssItems parses RSS and Atom feed entries', () => {
  const rss = `
    <rss><channel>
      <item>
        <title><![CDATA[Introducing GPT-5 Codex]]></title>
        <link>https://openai.com/index/gpt-5-codex</link>
        <pubDate>Mon, 14 Dec 2026 08:00:00 GMT</pubDate>
        <description>Faster agentic coding with 400k context.</description>
      </item>
    </channel></rss>
  `;
  const items = parseRssItems(rss);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Introducing GPT-5 Codex');
  assert.equal(items[0].url, 'https://openai.com/index/gpt-5-codex');
});

test('calibrateCatalogWithArtificialAnalysis updates TPS, intelligenceIndex, and USD pricing', () => {
  const catalog = {
    updatedAt: '2026-12-01',
    models: [
      {
        id: 'gpt-63-astra',
        name: 'OpenAI GPT-6.3 Astra (Codex 默认旗舰)',
        pricing: { currency: 'USD', inputPer1M: 8.0, outputPer1M: 40.0 },
        metrics: { tps: 80 }
      }
    ]
  };
  const aaModels = [
    {
      name: 'GPT-6.3 Astra',
      evaluations: { artificial_analysis_intelligence_index: 78.4, artificial_analysis_coding_index: 81.2 },
      performance_v3: { mean_output_tokens_per_second: 104.6 },
      pricing: { price_1m_input_tokens: 7.5, price_1m_output_tokens: 38.0 }
    }
  ];
  const { catalog: updated, matchedCount } = calibrateCatalogWithArtificialAnalysis(catalog, aaModels);
  assert.equal(matchedCount, 1);
  assert.equal(updated.models[0].metrics.tps, 105);
  assert.equal(updated.models[0].metrics.intelligenceIndex, 78.4);
  assert.equal(updated.models[0].pricing.inputPer1M, 7.5);
});
