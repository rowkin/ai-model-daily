/**
 * 即时通知推送脚本：当每日/定时巡检发现新增模型或 CLI 升级时，
 * 通过 NOTIFY_WEBHOOK_URL（兼容飞书、企业微信、钉钉或通用 JSON Webhook）第一时间推送提醒。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LATEST_NEW_PATH = path.resolve(__dirname, '../data/latest-new.json');

async function main() {
  const webhookUrl = process.env.NOTIFY_WEBHOOK_URL;
  if (!webhookUrl) {
    console.log('未配置 NOTIFY_WEBHOOK_URL，跳过 Webhook 推送（仍可通过 /feed.xml RSS 订阅）。');
    return;
  }

  let payload;
  try {
    payload = JSON.parse(await fs.readFile(LATEST_NEW_PATH, 'utf8'));
  } catch {
    console.log('无 latest-new.json，跳过推送。');
    return;
  }

  const items = payload?.items || [];
  if (items.length === 0) {
    console.log('本次巡检无新增动态，跳过推送。');
    return;
  }

  const lines = items.slice(0, 8).map(
    (item) => `• [${item.toolName}] ${item.title} (${item.date})\n  原文: ${item.sourceUrl}`
  );
  const summaryText = `【AI 模型咨询日报 · 即时升级提醒】\n本次发现 ${items.length} 条新动态（已自动沉淀至周报）：\n\n${lines.join('\n')}\n\n在线查看: https://ai-model-daily.rowkin.xyz`;

  // 兼容飞书 / 企微 / 钉钉 / Slack 的通用文本体
  const body = {
    msg_type: 'text',
    msgtype: 'text',
    content: { text: summaryText },
    text: { content: summaryText }
  };

  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000)
  });

  if (!res.ok) {
    throw new Error(`Webhook 推送失败: HTTP ${res.status}`);
  }
  console.log(`已成功推送 ${items.length} 条最新动态至 Webhook。`);
}

main().catch((err) => {
  console.error('Notify error:', err);
  process.exit(1);
});
