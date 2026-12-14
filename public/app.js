const state = {
  index: null,
  catalog: null,
  businessCases: null,
  ideFocus: null,
  ideFilter: 'all',
  viewMode: 'weekly',
  currentDate: null,
  currentWeek: null,
  currentMonth: null,
  currentItems: [],
  category: 'all',
  search: '',
  currency: 'CNY',
  selectedCaseId: 'repo-refactor',
  tasksPerDay: 100,
  cacheHitRate: 0.8
};

const els = {
  lastCrawlBadge: document.getElementById('last-crawl-badge'),
  dateStrip: document.getElementById('date-strip'),
  searchInput: document.getElementById('search-input'),
  categoryFilters: document.getElementById('category-filters'),
  dailySummaryBar: document.getElementById('daily-summary-bar'),
  dailyFeed: document.getElementById('daily-feed'),
  matrixContainer: document.getElementById('matrix-container'),
  standardMetricsGrid: document.getElementById('standard-metrics-grid'),
  caseSelect: document.getElementById('case-select'),
  tasksPerDay: document.getElementById('tasks-per-day'),
  cacheRateSlider: document.getElementById('cache-rate-slider'),
  cacheRateVal: document.getElementById('cache-rate-val'),
  caseDetailBanner: document.getElementById('case-detail-banner'),
  calcTableBody: document.getElementById('calc-table-body'),
  ideZoneContainer: document.getElementById('ide-zone-container'),
  sourcesDialog: document.getElementById('sources-dialog'),
  sourcesList: document.getElementById('sources-list')
};

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * 安全渲染轻量内联 Markdown（先 HTML 转义防 XSS，再转换标题前缀、加粗、行内代码与链接）
 */
function renderInlineMarkdown(str = '') {
  const cleaned = String(str).replace(/^#{1,6}\s+/, '').trim();
  let html = escapeHtml(cleaned);
  html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a class="inline-link" href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>');
  html = html.replace(/(^|[\s(>])(https?:\/\/[^\s<)]+)/g, '$1<a class="inline-link" href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
  return html;
}

function showFeedSkeleton() {
  els.dailyFeed.innerHTML = Array.from({ length: 2 })
    .map(
      () => `
      <div class="card skeleton-card">
        <div class="card-horizontal-body">
          <div class="card-left">
            <div class="skeleton skeleton-line" style="width: 45%;"></div>
            <div class="skeleton skeleton-title"></div>
            <div class="skeleton skeleton-line" style="width: 90%;"></div>
          </div>
          <div class="card-right">
            <div class="skeleton skeleton-line" style="width: 35%;"></div>
            <div class="skeleton skeleton-line" style="width: 95%;"></div>
            <div class="skeleton skeleton-box"></div>
          </div>
        </div>
      </div>`
    )
    .join('');
}

function formatMoney(amount, currency = 'CNY') {
  const symbol = currency === 'USD' ? '$' : '¥';
  if (amount < 0.01) return `${symbol}${amount.toFixed(4)}`;
  if (amount < 1) return `${symbol}${amount.toFixed(3)}`;
  return `${symbol}${amount.toFixed(2)}`;
}

function convertCurrency(amount, fromCurrency, toCurrency, usdToCny) {
  if (fromCurrency === toCurrency) return amount;
  if (fromCurrency === 'USD' && toCurrency === 'CNY') return amount * usdToCny;
  if (fromCurrency === 'CNY' && toCurrency === 'USD') return amount / usdToCny;
  return amount;
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url}`);
  return res.json();
}

function initTheme() {
  const saved = localStorage.getItem('ai-model-daily-theme') || 'light';
  document.documentElement.setAttribute('data-theme', saved);
  const btn = document.getElementById('btn-theme');
  btn.textContent = saved === 'dark' ? '浅色模式' : '深色模式';
  btn.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('ai-model-daily-theme', next);
    btn.textContent = next === 'dark' ? '浅色模式' : '深色模式';
  });
}

function initTabs() {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
    });
  });
}

function renderDateStrip() {
  document.querySelectorAll('[data-view-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.viewMode === state.viewMode);
  });

  if (state.viewMode === 'monthly') {
    const months = state.index?.monthly || [];
    const topMonths = months.slice(0, 6);
    els.dateStrip.innerHTML = topMonths
      .map(
        (m) => `
        <button class="date-pill ${m.monthKey === state.currentMonth ? 'active' : ''}" data-month="${escapeHtml(m.monthKey)}" type="button">
          <span>${escapeHtml(m.label)}</span>
          <span class="date-count">${m.count}</span>
        </button>`
      )
      .join('');

    els.dateStrip.querySelectorAll('button[data-month]').forEach((btn) => {
      btn.addEventListener('click', () => loadMonthly(btn.dataset.month));
    });
    return;
  }

  if (state.viewMode === 'weekly') {
    const weeks = state.index?.weekly || [];
    const topWeeks = weeks.slice(0, 5);
    els.dateStrip.innerHTML = topWeeks
      .map(
        (w) => `
        <button class="date-pill ${w.weekKey === state.currentWeek ? 'active' : ''}" data-week="${escapeHtml(w.weekKey)}" type="button">
          <span>${escapeHtml(w.label)}</span>
          <span class="date-count">${w.count}</span>
        </button>`
      )
      .join('');

    els.dateStrip.querySelectorAll('button[data-week]').forEach((btn) => {
      btn.addEventListener('click', () => loadWeekly(btn.dataset.week));
    });
    return;
  }

  const dates = state.index?.dates || [];
  const topDates = dates.slice(0, 6);
  els.dateStrip.innerHTML = topDates
    .map(
      (d) => `
      <button class="date-pill ${d.date === state.currentDate ? 'active' : ''}" data-date="${escapeHtml(d.date)}" type="button">
        <span>${escapeHtml(d.date)}</span>
        <span class="date-count">${d.count}</span>
      </button>`
    )
    .join('');

  if (dates.length > 6) {
    const select = document.createElement('select');
    select.className = 'date-pill';
    select.innerHTML = `<option value="">更多历史日期...</option>` + dates.slice(6).map((d) => `<option value="${escapeHtml(d.date)}">${escapeHtml(d.date)} (${d.count})</option>`).join('');
    select.addEventListener('change', (e) => {
      if (e.target.value) loadDaily(e.target.value);
    });
    els.dateStrip.appendChild(select);
  }

  els.dateStrip.querySelectorAll('button[data-date]').forEach((btn) => {
    btn.addEventListener('click', () => loadDaily(btn.dataset.date));
  });
}

function renderDailyFeed() {
  const keyword = state.search.trim().toLowerCase();
  const filtered = state.currentItems.filter((item) => {
    if (state.category !== 'all' && item.category !== state.category) return false;
    if (!keyword) return true;
    const text = `${item.toolName} ${item.vendor} ${item.title} ${item.version} ${item.summary} ${(item.highlights || []).join(' ')}`.toLowerCase();
    return text.includes(keyword);
  });

  const spotlightCount = filtered.filter((i) => i.spotlight).length;
  let periodLabel = state.currentDate || '-';
  let modeLabel = '日期';
  if (state.viewMode === 'weekly') {
    modeLabel = '周报周期';
    periodLabel = state.index?.weekly?.find((w) => w.weekKey === state.currentWeek)?.label || state.currentWeek || '-';
  } else if (state.viewMode === 'monthly') {
    modeLabel = '月度汇总';
    periodLabel = state.index?.monthly?.find((m) => m.monthKey === state.currentMonth)?.label || state.currentMonth || '-';
  }
  els.dailySummaryBar.innerHTML = `
    <span>当前${modeLabel}：<strong>${escapeHtml(periodLabel)}</strong> · 共展示 <strong>${filtered.length}</strong> 条官方升级动态（其中产研核心工具 ${spotlightCount} 条）</span>
    <span>所有条目均绑定官方 GitHub Release / 官方 RSS / HuggingFace 官方组织信源 · 新增动态自动推送并沉淀至周/月报</span>
  `;

  if (filtered.length === 0) {
    els.dailyFeed.innerHTML = `<div class="card"><p class="card-summary">当前筛选条件下暂无更新动态，可切换周期或放宽筛选条件。</p></div>`;
    return;
  }

  els.dailyFeed.innerHTML = filtered
    .map((item) => {
      const vsHtml = item.vsPrevious
        ? `<div class="vs-grid">
            <div class="vs-col">
              <div class="vs-pros">+ 相比 ${escapeHtml(item.previousGen || '上一代')} 优势</div>
              <ul>${(item.vsPrevious.pros || []).slice(0, 2).map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul>
            </div>
            <div class="vs-col">
              <div class="vs-cons">- 局限与注意</div>
              <ul>${(item.vsPrevious.cons || []).slice(0, 2).map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ul>
            </div>
          </div>`
        : '';

      return `
        <article class="card ${item.spotlight ? 'spotlight' : ''}">
          <div class="card-horizontal-body">
            <div class="card-left">
              <div>
                <div class="card-badges">
                  ${item.spotlight ? '<span class="badge badge-primary">产研核心</span>' : ''}
                  <span class="badge">${escapeHtml(item.categoryLabel || item.category)}</span>
                  <span class="badge badge-success">${escapeHtml(item.version)}</span>
                </div>
                <h3 class="card-title">${escapeHtml(item.title)}</h3>
                <div class="card-meta">${escapeHtml(item.vendor)} · 发布日期 ${escapeHtml(item.date)}</div>
              </div>
              <p class="card-summary">${renderInlineMarkdown(item.summary)}</p>
              <div class="token-bar">
                <strong>Token 与效能参考：</strong>${renderInlineMarkdown(item.tokenImpact || '详见基准矩阵')}
              </div>
            </div>
            <div class="card-right">
              <div>
                <div class="block-title">升级内容要点</div>
                <ul class="highlights-list">
                  ${(item.highlights || []).map((h) => `<li>${renderInlineMarkdown(h)}</li>`).join('')}
                </ul>
              </div>
              ${vsHtml}
            </div>
          </div>
          <div class="card-foot">
            <span class="badge">${escapeHtml(item.sourceName)}</span>
            <a class="source-link" href="${escapeHtml(item.sourceUrl)}" target="_blank" rel="noopener noreferrer">查看官方原文 →</a>
          </div>
        </article>
      `;
    })
    .join('');
}

async function loadDaily(date) {
  state.viewMode = 'daily';
  state.currentDate = date;
  renderDateStrip();
  showFeedSkeleton();
  try {
    const data = await fetchJson(`./data/daily/${date}.json`);
    state.currentItems = data.items || [];
  } catch {
    state.currentItems = [];
  }
  renderDailyFeed();
}

async function loadWeekly(weekKey) {
  state.viewMode = 'weekly';
  state.currentWeek = weekKey;
  renderDateStrip();
  showFeedSkeleton();
  try {
    const data = await fetchJson(`./data/weekly/${weekKey}.json`);
    state.currentItems = data.items || [];
  } catch {
    state.currentItems = [];
  }
  renderDailyFeed();
}

async function loadMonthly(monthKey) {
  state.viewMode = 'monthly';
  state.currentMonth = monthKey;
  renderDateStrip();
  showFeedSkeleton();
  try {
    const data = await fetchJson(`./data/monthly/${monthKey}.json`);
    state.currentItems = data.items || [];
  } catch {
    state.currentItems = [];
  }
  renderDailyFeed();
}

function renderFeedCardHtml(item) {
  const vsHtml = item.vsPrevious
    ? `<div class="vs-grid">
        <div class="vs-col">
          <div class="vs-pros">+ 相比 ${escapeHtml(item.previousGen || '上一代')} 优势</div>
          <ul>${(item.vsPrevious.pros || []).slice(0, 2).map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul>
        </div>
        <div class="vs-col">
          <div class="vs-cons">- 局限与注意</div>
          <ul>${(item.vsPrevious.cons || []).slice(0, 2).map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ul>
        </div>
      </div>`
    : '';

  return `
    <article class="card ${item.spotlight ? 'spotlight' : ''}">
      <div class="card-horizontal-body">
        <div class="card-left">
          <div>
            <div class="card-badges">
              ${item.spotlight ? '<span class="badge badge-primary">产研核心</span>' : ''}
              <span class="badge">${escapeHtml(item.categoryLabel || item.category)}</span>
              <span class="badge badge-success">${escapeHtml(item.version)}</span>
            </div>
            <h3 class="card-title">${escapeHtml(item.title)}</h3>
            <div class="card-meta">${escapeHtml(item.vendor)} · 发布日期 ${escapeHtml(item.date)}</div>
          </div>
          <p class="card-summary">${renderInlineMarkdown(item.summary)}</p>
          <div class="token-bar">
            <strong>Token 与效能参考：</strong>${renderInlineMarkdown(item.tokenImpact || '详见基准矩阵')}
          </div>
        </div>
        <div class="card-right">
          <div>
            <div class="block-title">升级内容要点</div>
            <ul class="highlights-list">
              ${(item.highlights || []).map((h) => `<li>${renderInlineMarkdown(h)}</li>`).join('')}
            </ul>
          </div>
          ${vsHtml}
        </div>
      </div>
      <div class="card-foot">
        <span class="badge">${escapeHtml(item.sourceName)}</span>
        <a class="source-link" href="${escapeHtml(item.sourceUrl)}" target="_blank" rel="noopener noreferrer">查看官方原文 →</a>
      </div>
    </article>
  `;
}

function renderIdeZone() {
  const focus = state.ideFocus;
  if (!focus) return;

  const blocks = [];
  if (state.ideFilter === 'all' || state.ideFilter === 'antigravity') {
    blocks.push(focus.antigravity);
  }
  if (state.ideFilter === 'all' || state.ideFilter === 'chatgpt') {
    blocks.push(focus.chatgptCodex);
  }

  els.ideZoneContainer.innerHTML = blocks
    .map(
      (b) => `
      <div class="ide-section">
        <div class="ide-header-bar">
          <h3>${escapeHtml(b.title)} · 当前可用模型与最新动态</h3>
          <a class="source-link" href="${escapeHtml(b.blogUrl)}" target="_blank" rel="noopener noreferrer">访问官方博客 →</a>
        </div>
        <div class="roster-grid">
          ${(b.defaultModels || [])
            .map(
              (m) => `
            <div class="roster-card">
              <div class="roster-name">${escapeHtml(m.name)}</div>
              <div class="roster-role">${escapeHtml(m.role)}</div>
              <div class="roster-price">${escapeHtml(m.pricing)}</div>
            </div>`
            )
            .join('')}
        </div>
        <div class="feed-grid">
          ${(b.updates || []).map((item) => renderFeedCardHtml(item)).join('')}
        </div>
      </div>`
    )
    .join('');
}
function renderMatrix() {
  const models = state.catalog?.models || [];
  const usdToCny = state.catalog?.usdToCny || 7.25;
  const groups = [
    { key: 'coding-agent', title: '产研核心编码工具 (Codex / Claude Code / Gemini CLI)' },
    { key: 'domestic-reasoning', title: '国内大模型 · 通用推理与对话' },
    { key: 'domestic-coding', title: '国内大模型 · 代码与 Agent 专用' },
    { key: 'domestic-multimodal', title: '国内大模型 · 多模态 (视觉 / 视频 / 语音)' }
  ];

  els.matrixContainer.innerHTML = groups
    .map((group) => {
      const groupModels = models.filter((m) => m.category === group.key);
      if (groupModels.length === 0) return '';
      return `
        <div class="matrix-group">
          <h3 class="matrix-group-title">${escapeHtml(group.title)}</h3>
          <div class="feed-grid">
            ${groupModels
              .map((m) => {
                const p = m.pricing;
                const priceLine = p.perUnitNote
                  ? p.perUnitNote
                  : `输入 ${formatMoney(convertCurrency(p.inputPer1M, p.currency, state.currency, usdToCny), state.currency)} · 缓存 ${formatMoney(convertCurrency(p.cachedInputPer1M, p.currency, state.currency, usdToCny), state.currency)} · 输出 ${formatMoney(convertCurrency(p.outputPer1M, p.currency, state.currency, usdToCny), state.currency)} / 1M`;

                return `
                  <article class="card">
                    <div class="card-horizontal-body">
                      <div class="card-left">
                        <div>
                          <div class="card-badges">
                            <span class="badge badge-primary">${escapeHtml(m.vendor)}</span>
                            <span class="badge">上下文 ${escapeHtml(m.contextWindow)}</span>
                            ${typeof m.metrics?.intelligenceIndex === 'number' ? `<span class="badge badge-success">AA 智力分 ${m.metrics.intelligenceIndex}</span>` : ''}
                          </div>
                          <h4 class="card-title">${escapeHtml(m.name)}</h4>
                          <div class="card-meta">对标上一代：${escapeHtml(m.previousGen)}</div>
                        </div>
                        <div class="token-bar">
                          <strong>标准指标：</strong>TTFT ${m.metrics.ttftMs}ms · ${m.metrics.tps} tok/s · 思考倍率 ${m.metrics.reasoningOverhead}x · Pass@1 ${Math.round(m.metrics.passAt1 * 100)}%
                          <br/><strong>官方参考价：</strong>${escapeHtml(priceLine)}
                        </div>
                      </div>
                      <div class="card-right">
                        <div class="vs-grid">
                          <div class="vs-col">
                            <div class="vs-pros">+ 相比上代优势</div>
                            <ul>${m.vsPrevious.pros.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
                          </div>
                          <div class="vs-col">
                            <div class="vs-cons">- 局限与注意</div>
                            <ul>${m.vsPrevious.cons.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div class="card-foot">
                      <span>适用：${escapeHtml((m.recommendedScenarios || []).join(' / '))}</span>
                      <a class="source-link" href="${escapeHtml(m.pricingUrl || m.officialUrl)}" target="_blank" rel="noopener noreferrer">官方定价/文档 →</a>
                    </div>
                  </article>
                `;
              })
              .join('')}
          </div>
        </div>
      `;
    })
    .join('');
}

function renderStandardMetrics() {
  const metrics = state.businessCases?.standardMetrics || [];
  els.standardMetricsGrid.innerHTML = metrics
    .map(
      (m) => `
      <div class="metric-card">
        <h3>${escapeHtml(m.name)}</h3>
        <div class="metric-formula">${escapeHtml(m.formula)}</div>
        <p class="metric-why">${escapeHtml(m.why)}</p>
      </div>`
    )
    .join('');
}

function renderCalculator() {
  const cases = state.businessCases?.cases || [];
  const activeCase = cases.find((c) => c.id === state.selectedCaseId) || cases[0];
  if (!activeCase) return;

  els.caseDetailBanner.innerHTML = `
    <strong>[${escapeHtml(activeCase.badge)}] ${escapeHtml(activeCase.name)}</strong> — ${escapeHtml(activeCase.description)}
    <br/><span>基准画像：单轮输入 ${(activeCase.profile.inputTokensPerTurn / 1000).toFixed(0)}K Tokens · 输出 ${(activeCase.profile.outputTokensPerTurn / 1000).toFixed(1)}K Tokens · 基准轮次 ${activeCase.profile.turnsBase} 轮</span>
    <br/><span><strong>产研洞察：</strong>${escapeHtml(activeCase.keyInsight)}</span>
  `;

  const usdToCny = state.catalog?.usdToCny || 7.25;
  const tokenModels = (state.catalog?.models || []).filter((m) => m.pricing && m.pricing.inputPer1M > 0);

  const rows = tokenModels.map((m) => {
    const inPrice = convertCurrency(m.pricing.inputPer1M, m.pricing.currency, state.currency, usdToCny);
    const cachePrice = convertCurrency(m.pricing.cachedInputPer1M, m.pricing.currency, state.currency, usdToCny);
    const outPrice = convertCurrency(m.pricing.outputPer1M, m.pricing.currency, state.currency, usdToCny);

    const hit = state.cacheHitRate;
    const effectiveInputCostPerTurn =
      (activeCase.profile.inputTokensPerTurn / 1_000_000) * ((1 - hit) * inPrice + hit * cachePrice);
    const effectiveOutputCostPerTurn =
      (activeCase.profile.outputTokensPerTurn / 1_000_000) * m.metrics.reasoningOverhead * outPrice;

    // 结合 Pass@1 返工系数调整真实轮次
    const turns = activeCase.profile.turnsBase * (m.metrics.avgTurnsPerTask / 1.5);
    const costPerTask = (effectiveInputCostPerTurn + effectiveOutputCostPerTurn) * turns;
    const monthlyCost = costPerTask * state.tasksPerDay * 30;
    const estSeconds = (m.metrics.ttftMs / 1000 + (activeCase.profile.outputTokensPerTurn * m.metrics.reasoningOverhead) / m.metrics.tps) * turns;
    const isRecommended = (activeCase.recommendedIds || []).includes(m.id);

    return {
      m,
      inPrice,
      cachePrice,
      outPrice,
      turns,
      costPerTask,
      monthlyCost,
      estSeconds,
      isRecommended
    };
  });

  rows.sort((a, b) => {
    if (a.isRecommended !== b.isRecommended) return a.isRecommended ? -1 : 1;
    return a.costPerTask - b.costPerTask;
  });

  els.calcTableBody.innerHTML = rows
    .map(
      (r) => `
      <tr>
        <td><strong>${escapeHtml(r.m.name)}</strong><br/><span class="card-meta">${escapeHtml(r.m.vendor)}</span></td>
        <td>${formatMoney(r.inPrice, state.currency)} / ${formatMoney(r.cachePrice, state.currency)} / ${formatMoney(r.outPrice, state.currency)}</td>
        <td>${r.m.metrics.reasoningOverhead}x 思考 · ${r.turns.toFixed(1)} 轮<br/><span class="card-meta">Pass@1: ${Math.round(r.m.metrics.passAt1 * 100)}%</span></td>
        <td><strong>${formatMoney(r.costPerTask, state.currency)}</strong></td>
        <td><strong>${formatMoney(r.monthlyCost, state.currency)}</strong></td>
        <td>${r.estSeconds.toFixed(1)}s</td>
        <td>${r.isRecommended ? '<span class="badge badge-success">场景推荐</span>' : '<span class="badge">备选参考</span>'}</td>
      </tr>`
    )
    .join('');
}

function renderSourcesDialog() {
  const list = state.index?.sourceHealth || [];
  els.sourcesList.innerHTML = list
    .map(
      (s) => `
      <div class="source-row">
        <div>
          <strong>${escapeHtml(s.label)}</strong>
          <div class="card-meta">${escapeHtml(s.type)} · 本次抓取 ${s.itemCount} 条</div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="badge ${s.status === 'ok' ? 'badge-success' : 'badge-warning'}">${s.status === 'ok' ? '正常' : s.status === 'unconfigured' ? '待配置 Key' : '异常'}</span>
          <a class="source-link" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">源地址</a>
        </div>
      </div>`
    )
    .join('');
}

async function bootstrap() {
  initTheme();
  initTabs();

  const [index, catalog, businessCases, ideFocus] = await Promise.all([
    fetchJson('./data/index.json'),
    fetchJson('./data/models-catalog.json'),
    fetchJson('./data/business-cases.json'),
    fetchJson('./data/ide-focus.json').catch(() => null)
  ]);

  state.index = index;
  state.catalog = catalog;
  state.businessCases = businessCases;
  state.ideFocus = ideFocus;

  const crawlDate = index.lastCrawlAt ? new Date(index.lastCrawlAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }) : '-';
  els.lastCrawlBadge.textContent = `最近同步：${crawlDate}`;

  els.categoryFilters.querySelectorAll('.filter-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      els.categoryFilters.querySelectorAll('.filter-chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      state.category = chip.dataset.cat;
      renderDailyFeed();
    });
  });

  els.searchInput.addEventListener('input', (e) => {
    state.search = e.target.value;
    renderDailyFeed();
  });

  document.querySelectorAll('[data-currency]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-currency]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.currency = btn.dataset.currency;
      renderMatrix();
      renderCalculator();
    });
  });

  els.caseSelect.innerHTML = (businessCases.cases || [])
    .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`)
    .join('');
  els.caseSelect.value = state.selectedCaseId;
  els.caseSelect.addEventListener('change', (e) => {
    state.selectedCaseId = e.target.value;
    const found = (businessCases.cases || []).find((c) => c.id === state.selectedCaseId);
    if (found) {
      state.cacheHitRate = found.profile.cacheHitRate;
      els.cacheRateSlider.value = String(Math.round(state.cacheHitRate * 100));
      els.cacheRateVal.textContent = `${els.cacheRateSlider.value}%`;
    }
    renderCalculator();
  });

  els.tasksPerDay.addEventListener('input', (e) => {
    state.tasksPerDay = Math.max(1, Number(e.target.value) || 1);
    renderCalculator();
  });

  els.cacheRateSlider.addEventListener('input', (e) => {
    state.cacheHitRate = Number(e.target.value) / 100;
    els.cacheRateVal.textContent = `${e.target.value}%`;
    renderCalculator();
  });

  document.getElementById('btn-sources').addEventListener('click', () => {
    renderSourcesDialog();
    els.sourcesDialog.showModal();
  });
  document.getElementById('btn-close-sources').addEventListener('click', () => {
    els.sourcesDialog.close();
  });

  document.querySelectorAll('[data-view-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.viewMode === 'monthly') {
        loadMonthly(state.currentMonth || index.latestMonth);
      } else if (btn.dataset.viewMode === 'weekly') {
        loadWeekly(state.currentWeek || index.latestWeek);
      } else {
        loadDaily(state.currentDate || index.latestDate);
      }
    });
  });

  document.querySelectorAll('[data-ide-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-ide-filter]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.ideFilter = btn.dataset.ideFilter;
      renderIdeZone();
    });
  });

  if (index.latestWeek) {
    await loadWeekly(index.latestWeek);
  } else {
    await loadDaily(index.latestDate);
  }
  renderIdeZone();
  renderMatrix();
  renderStandardMetrics();
  renderCalculator();
}

bootstrap().catch((err) => {
  console.error(err);
  els.dailyFeed.innerHTML = `<div class="card"><p class="card-summary">数据加载失败：${escapeHtml(err.message)}</p></div>`;
});
