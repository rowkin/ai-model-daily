/**
 * 权威信源注册表：仅接入官方 GitHub 仓库、官方博客 RSS 与 HuggingFace 官方组织 API，
 * 杜绝二手营销号或未核实聚合站，确保每条日报均有可点击溯源的官方原文链接。
 */

export const GITHUB_RELEASE_SOURCES = [
  {
    id: 'openai-codex',
    repo: 'openai/codex',
    toolName: 'OpenAI Codex CLI',
    vendor: 'OpenAI',
    region: 'global',
    category: 'coding-agent',
    categoryLabel: '产研编码工具',
    spotlight: true,
    previousGen: 'GPT-6.2 Astra / GPT-5.3 Codex',
    catalogModelId: 'gpt-63-astra'
  },
  {
    id: 'google-gemini-cli',
    repo: 'google-gemini/gemini-cli',
    toolName: 'Google Gemini CLI',
    vendor: 'Google',
    region: 'global',
    category: 'coding-agent',
    categoryLabel: '产研编码工具',
    spotlight: true,
    previousGen: 'Gemini 3.x CLI',
    catalogModelId: 'gemini-4-neon'
  },
  {
    id: 'anthropic-claude-code',
    repo: 'anthropics/claude-code',
    toolName: 'Anthropic Claude Code',
    vendor: 'Anthropic',
    region: 'global',
    category: 'coding-agent',
    categoryLabel: '产研编码工具',
    spotlight: true,
    previousGen: 'Claude Code (Sonnet 4.5)',
    catalogModelId: 'claude-code-sonnet55'
  },
  {
    id: 'qwen-agent',
    repo: 'QwenLM/Qwen-Agent',
    toolName: 'Qwen-Agent (通义千问智能体)',
    vendor: '阿里云 通义千问',
    region: 'domestic',
    category: 'domestic-coding',
    categoryLabel: '国内 · 代码与 Agent 专用',
    spotlight: false,
    previousGen: 'Qwen-Agent 0.0.x',
    catalogModelId: 'qwen3-coder'
  },
  {
    id: 'qwen3-coder-repo',
    repo: 'QwenLM/Qwen3-Coder',
    toolName: 'Qwen3-Coder',
    vendor: '阿里云 通义千问',
    region: 'domestic',
    category: 'domestic-coding',
    categoryLabel: '国内 · 代码与 Agent 专用',
    spotlight: false,
    previousGen: 'Qwen2.5-Coder-32B',
    catalogModelId: 'qwen3-coder'
  },
  {
    id: 'deepseek-v3-repo',
    repo: 'deepseek-ai/DeepSeek-V3',
    toolName: 'DeepSeek-V3',
    vendor: '深度求索 DeepSeek',
    region: 'domestic',
    category: 'domestic-reasoning',
    categoryLabel: '国内 · 通用推理与对话',
    spotlight: false,
    previousGen: 'DeepSeek-V3 / R1',
    catalogModelId: 'deepseek-v4-pro'
  }
];

export const OFFICIAL_RSS_SOURCES = [
  {
    id: 'antigravity-blog-rss',
    url: 'https://antigravity.google/blog/rss.xml',
    sourceName: 'Antigravity Official Blog',
    vendor: 'Google Antigravity',
    region: 'global',
    category: 'coding-agent',
    categoryLabel: '产研编码工具',
    ideTag: 'antigravity',
    keywords: ['gemini', 'antigravity', 'claude', 'agent', 'mcp', 'ide', 'code', 'teamwork', 'nano']
  },
  {
    id: 'openai-news-rss',
    url: 'https://openai.com/news/rss.xml',
    sourceName: 'OpenAI Official News',
    vendor: 'OpenAI',
    region: 'global',
    category: 'global-foundation',
    categoryLabel: '海外基座模型',
    ideTag: 'chatgpt-codex',
    keywords: ['gpt', 'codex', 'chatgpt', 'o3', 'o4', 'api', 'model', 'reasoning', 'realtime', 'sora']
  },
  {
    id: 'google-ai-rss',
    url: 'https://blog.google/technology/ai/rss/',
    sourceName: 'Google AI Official Blog',
    vendor: 'Google',
    region: 'global',
    category: 'global-foundation',
    categoryLabel: '海外基座模型',
    keywords: ['gemini', 'gemma', 'veo', 'imagen', 'jules', 'cli', 'developer', 'api', 'token']
  },
  {
    id: 'qwen-blog-rss',
    url: 'https://qwenlm.github.io/blog/index.xml',
    sourceName: 'Qwen Official Blog',
    vendor: '阿里云 通义千问',
    region: 'domestic',
    category: 'domestic-reasoning',
    categoryLabel: '国内 · 通用推理与对话',
    keywords: ['qwen', 'coder', 'vl', 'omni', 'thinking', 'release', 'model']
  }
];

export const HUGGINGFACE_ORG_SOURCES = [
  {
    id: 'hf-deepseek',
    org: 'deepseek-ai',
    vendor: '深度求索 DeepSeek',
    region: 'domestic',
    defaultCategory: 'domestic-reasoning',
    defaultCategoryLabel: '国内 · 通用推理与对话',
    catalogModelId: 'deepseek-v4-pro'
  },
  {
    id: 'hf-qwen',
    org: 'Qwen',
    vendor: '阿里云 通义千问',
    region: 'domestic',
    defaultCategory: 'domestic-reasoning',
    defaultCategoryLabel: '国内 · 通用推理与对话',
    catalogModelId: 'qwen38-max'
  },
  {
    id: 'hf-zai',
    org: 'zai-org',
    vendor: '智谱 AI',
    region: 'domestic',
    defaultCategory: 'domestic-reasoning',
    defaultCategoryLabel: '国内 · 通用推理与对话',
    catalogModelId: 'glm-54'
  },
  {
    id: 'hf-moonshot',
    org: 'moonshotai',
    vendor: '月之暗面 Moonshot',
    region: 'domestic',
    defaultCategory: 'domestic-reasoning',
    defaultCategoryLabel: '国内 · 通用推理与对话',
    catalogModelId: 'kimi-k3-pro'
  },
  {
    id: 'hf-bytedance-seed',
    org: 'ByteDance-Seed',
    vendor: '字节跳动 Seed',
    region: 'domestic',
    defaultCategory: 'domestic-reasoning',
    defaultCategoryLabel: '国内 · 通用推理与对话',
    catalogModelId: 'doubao-seed-16'
  }
];
