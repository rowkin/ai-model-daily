import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function copyDir(src, dest) {
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDir(srcPath, destPath);
    } else {
      await fs.copyFile(srcPath, destPath);
    }
  }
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
    <description>实时追踪 Codex、Gemini、Claude Code 及国内主流大模型升级动态，并自动沉淀为周报。</description>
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
  await copyDir(DATA_DIR, path.join(DIST_DIR, 'data'));
  await generateRssFeed();
  console.log(`构建完成：已输出静态站点与 RSS (/feed.xml) 至 ${DIST_DIR}`);
}

build().catch((err) => {
  console.error('Build failed:', err);
  process.exit(1);
});
