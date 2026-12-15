import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isWithinRecentDays } from './analyzer.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const DAILY_RETENTION_DAYS = 90;

function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function copyDir(src, dest, fileFilter = null) {
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDir(srcPath, destPath, fileFilter);
    } else if (!fileFilter || fileFilter(srcPath, entry.name)) {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

async function copyDataWithRetention() {
  const distDataDir = path.join(DIST_DIR, 'data');
  await fs.mkdir(distDataDir, { recursive: true });

  const indexRaw = await fs.readFile(path.join(DATA_DIR, 'index.json'), 'utf8');
  const index = JSON.parse(indexRaw);
  const refDate = index.latestDate || new Date().toISOString().slice(0, 10);

  // 复制顶层 JSON 文件，index.json 的 dates 仅保留近 90 天以避免前端请求 404，monthly 保持全量
  const entries = await fs.readdir(DATA_DIR, { withFileTypes: true });
  let dailyKept = 0;
  let dailySkipped = 0;

  for (const entry of entries) {
    const srcPath = path.join(DATA_DIR, entry.name);
    const destPath = path.join(distDataDir, entry.name);

    if (entry.isDirectory()) {
      if (entry.name === 'daily') {
        await copyDir(srcPath, destPath, (_full, fileName) => {
          const dateStr = fileName.replace('.json', '');
          const keep = isWithinRecentDays(dateStr, DAILY_RETENTION_DAYS, refDate);
          if (keep) dailyKept += 1;
          else dailySkipped += 1;
          return keep;
        });
      } else {
        await copyDir(srcPath, destPath);
      }
    } else if (entry.name === 'index.json') {
      const filteredIndex = {
        ...index,
        dates: (index.dates || []).filter((d) => isWithinRecentDays(d.date, DAILY_RETENTION_DAYS, refDate)),
        dailyRetentionDays: DAILY_RETENTION_DAYS
      };
      await fs.writeFile(destPath, JSON.stringify(filteredIndex, null, 2));
    } else {
      await fs.copyFile(srcPath, destPath);
    }
  }

  console.log(`数据打包策略：保留全量 monthly/weekly，daily 保留近 ${DAILY_RETENTION_DAYS} 天（${dailyKept} 个，跳过历史 ${dailySkipped} 个，仍完整留存 GitHub）。`);
}

async function generateRssFeed() {
  try {
    const index = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'index.json'), 'utf8'));
    const recentItems = [];
    for (const d of (index.dates || []).slice(0, 10)) {
      try {
        const day = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'daily', `${d.date}.json`), 'utf8'));
        recentItems.push(...(day.items || []));
      } catch {
        // ignore missing file
      }
      if (recentItems.length >= 25) break;
    }

    const itemsXml = recentItems.slice(0, 25).map((item) => `
    <item>
      <title>${escapeXml(`[${item.toolName}] ${item.title}`)}</title>
      <link>${escapeXml(item.sourceUrl)}</link>
      <guid isPermaLink="false">${escapeXml(item.id)}</guid>
      <pubDate>${new Date(item.publishedAt || item.date).toUTCString()}</pubDate>
      <description>${escapeXml(item.summary || '')}</description>
    </item>`).join('\n');

    const rss = `<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0">
  <channel>
    <title>AI 模型咨询日报 · 产研升级雷达</title>
    <link>https://ai-model-daily.rowkin.xyz/</link>
    <description>实时追踪 Codex、Gemini、Claude Code 及国内主流大模型升级动态，并自动沉淀为周报与月报。</description>
    <language>zh-cn</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
    ${itemsXml}
  </channel>
</rss>`;

    await fs.writeFile(path.join(DIST_DIR, 'feed.xml'), rss.trim() + '\n');
  } catch (err) {
    console.warn('生成 feed.xml 失败（跳过）:', err.message);
  }
}

async function build() {
  await fs.rm(DIST_DIR, { recursive: true, force: true });
  await copyDir(PUBLIC_DIR, DIST_DIR);
  await copyDataWithRetention();
  await generateRssFeed();
  console.log(`构建完成：已输出静态站点与 RSS (/feed.xml) 至 ${DIST_DIR}`);
}

build().catch((err) => {
  console.error('Build failed:', err);
  process.exit(1);
});
