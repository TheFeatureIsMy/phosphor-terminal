/**
 * Provider Schema 映射(与后端 ProviderConfigSchema 对齐):
 * 每个 provider 的 config/credentials 字段、默认值、标签。
 * 用于连接页动态渲染表单。字段名与后端 adapter 的 config / credentials 对齐。
 */

export interface FieldDef {
  key: string;
  label: string;
  type: "text" | "password" | "number" | "url" | "boolean";
  defaultValue?: string;
  placeholder?: string;
  required?: boolean;
  hint?: string;
}

export interface ProviderSchema {
  category: string;
  name: string;
  label: string;
  configFields: FieldDef[];
  credentialFields: FieldDef[];
}

/* ---------- LLM ---------- */

const LLM_PROVIDERS: ProviderSchema[] = [
  {
    category: "llm", name: "openai", label: "OpenAI",
    configFields: [
      { key: "base_url", label: "Base URL", type: "url", defaultValue: "https://api.openai.com/v1", hint: "API 端点地址" },
      { key: "model", label: "模型", type: "text", defaultValue: "gpt-4o", placeholder: "gpt-4o / gpt-4o-mini / o1", hint: "默认使用的模型" },
    ],
    credentialFields: [
      { key: "api_key", label: "API Key", type: "password", required: true, placeholder: "sk-..." },
    ],
  },
  {
    category: "llm", name: "anthropic", label: "Anthropic",
    configFields: [
      { key: "model", label: "模型", type: "text", defaultValue: "claude-sonnet-4-20250514", placeholder: "claude-sonnet-4-20250514", hint: "默认使用的模型" },
    ],
    credentialFields: [
      { key: "api_key", label: "API Key", type: "password", required: true, placeholder: "sk-ant-..." },
    ],
  },
  {
    category: "llm", name: "deepseek", label: "DeepSeek",
    configFields: [
      { key: "base_url", label: "Base URL", type: "url", defaultValue: "https://api.deepseek.com/v1", hint: "API 端点地址" },
      { key: "model", label: "模型", type: "text", defaultValue: "deepseek-chat", placeholder: "deepseek-chat / deepseek-reasoner" },
    ],
    credentialFields: [
      { key: "api_key", label: "API Key", type: "password", required: true, placeholder: "sk-..." },
    ],
  },
  {
    category: "llm", name: "ollama", label: "Ollama (本地)",
    configFields: [
      { key: "base_url", label: "Base URL", type: "url", defaultValue: "http://localhost:11434", hint: "Ollama 服务地址" },
      { key: "model", label: "模型", type: "text", defaultValue: "qwen2.5:7b", placeholder: "qwen2.5:7b / llama3:8b" },
    ],
    credentialFields: [],
  },
  {
    category: "llm", name: "qwen", label: "通义千问",
    configFields: [
      { key: "base_url", label: "Base URL", type: "url", defaultValue: "https://dashscope.aliyuncs.com/compatible-mode/v1", hint: "阿里云 DashScope 端点" },
      { key: "model", label: "模型", type: "text", defaultValue: "qwen-plus", placeholder: "qwen-plus / qwen-max" },
    ],
    credentialFields: [
      { key: "api_key", label: "API Key", type: "password", required: true, placeholder: "sk-..." },
    ],
  },
  {
    category: "llm", name: "zhipu", label: "智谱 GLM",
    configFields: [
      { key: "base_url", label: "Base URL", type: "url", defaultValue: "https://open.bigmodel.cn/api/paas/v4", hint: "智谱开放平台端点" },
      { key: "model", label: "模型", type: "text", defaultValue: "glm-4", placeholder: "glm-4 / glm-4-flash" },
    ],
    credentialFields: [
      { key: "api_key", label: "API Key", type: "password", required: true },
    ],
  },
  {
    category: "llm", name: "moonshot", label: "Moonshot (Kimi)",
    configFields: [
      { key: "base_url", label: "Base URL", type: "url", defaultValue: "https://api.moonshot.cn/v1", hint: "Moonshot 端点" },
      { key: "model", label: "模型", type: "text", defaultValue: "moonshot-v1-8k", placeholder: "moonshot-v1-8k / moonshot-v1-32k" },
    ],
    credentialFields: [
      { key: "api_key", label: "API Key", type: "password", required: true, placeholder: "sk-..." },
    ],
  },
  {
    category: "llm", name: "gemini", label: "Google Gemini",
    configFields: [
      { key: "model", label: "模型", type: "text", defaultValue: "gemini-2.0-flash", placeholder: "gemini-2.0-flash / gemini-2.5-pro" },
    ],
    credentialFields: [
      { key: "api_key", label: "API Key", type: "password", required: true },
    ],
  },
  {
    category: "llm", name: "groq", label: "Groq",
    configFields: [
      { key: "base_url", label: "Base URL", type: "url", defaultValue: "https://api.groq.com/openai/v1", hint: "Groq 端点" },
      { key: "model", label: "模型", type: "text", defaultValue: "llama-3.3-70b-versatile", placeholder: "llama-3.3-70b-versatile" },
    ],
    credentialFields: [
      { key: "api_key", label: "API Key", type: "password", required: true, placeholder: "gsk_..." },
    ],
  },
  {
    category: "llm", name: "azure_openai", label: "Azure OpenAI",
    configFields: [
      { key: "endpoint", label: "Endpoint", type: "url", placeholder: "https://your-resource.openai.azure.com", required: true, hint: "Azure 资源端点" },
      { key: "deployment", label: "部署名", type: "text", placeholder: "gpt-4o", required: true, hint: "Azure 部署名称" },
      { key: "model", label: "模型", type: "text", defaultValue: "gpt-4o", placeholder: "gpt-4o" },
    ],
    credentialFields: [
      { key: "api_key", label: "API Key", type: "password", required: true },
    ],
  },
  {
    category: "llm", name: "xai_grok", label: "Grok (xAI)",
    configFields: [
      { key: "base_url", label: "Base URL", type: "url", defaultValue: "https://api.x.ai/v1", hint: "xAI API 端点" },
      { key: "model", label: "模型", type: "text", defaultValue: "grok-3-mini", placeholder: "grok-3 / grok-3-mini" },
    ],
    credentialFields: [
      { key: "api_key", label: "API Key", type: "password", required: true, placeholder: "xai-..." },
    ],
  },
  {
    category: "llm", name: "openrouter", label: "OpenRouter (一键聚合)",
    configFields: [
      { key: "base_url", label: "Base URL", type: "url", defaultValue: "https://openrouter.ai/api/v1", hint: "一次授权使用全模型" },
      { key: "model", label: "模型", type: "text", defaultValue: "anthropic/claude-sonnet-4", placeholder: "openai/gpt-4o / x-ai/grok-3" },
    ],
    credentialFields: [
      { key: "api_key", label: "API Key（或用下方 OAuth 一键登录）", type: "password", required: true, placeholder: "sk-or-v1-..." },
    ],
  },
  {
    category: "llm", name: "local_bridge", label: "本地 CLI / AI 网关",
    configFields: [
      { key: "base_url", label: "网关地址", type: "url", defaultValue: "http://127.0.0.1:4000/v1", hint: "LiteLLM / OneAPI / 本机兼容端口" },
      { key: "model", label: "模型名", type: "text", defaultValue: "default", placeholder: "default / qwen2.5" },
    ],
    credentialFields: [
      { key: "api_key", label: "Bearer Key（无鉴权留空）", type: "password", placeholder: "可选" },
    ],
  },
];

/* ---------- CEX ---------- */

const CEX_PROVIDERS: ProviderSchema[] = [
  {
    category: "cex", name: "binance", label: "Binance",
    configFields: [
      { key: "base_url", label: "Base URL", type: "url", defaultValue: "https://api.binance.com" },
    ],
    credentialFields: [
      { key: "api_key", label: "API Key", type: "password", required: true },
      { key: "api_secret", label: "API Secret", type: "password", required: true },
    ],
  },
  {
    category: "cex", name: "okx", label: "OKX",
    configFields: [
      { key: "base_url", label: "Base URL", type: "url", defaultValue: "https://www.okx.com" },
    ],
    credentialFields: [
      { key: "api_key", label: "API Key", type: "password", required: true },
      { key: "api_secret", label: "API Secret", type: "password", required: true },
      { key: "passphrase", label: "Passphrase", type: "password", required: true, hint: "创建 API 时设置的密码" },
    ],
  },
  {
    category: "cex", name: "bybit", label: "Bybit",
    configFields: [
      { key: "base_url", label: "Base URL", type: "url", defaultValue: "https://api.bybit.com" },
    ],
    credentialFields: [
      { key: "api_key", label: "API Key", type: "password", required: true },
      { key: "api_secret", label: "API Secret", type: "password", required: true },
    ],
  },
  {
    category: "cex", name: "bitget", label: "Bitget",
    configFields: [
      { key: "base_url", label: "Base URL", type: "url", defaultValue: "https://api.bitget.com" },
    ],
    credentialFields: [
      { key: "api_key", label: "API Key", type: "password", required: true },
      { key: "api_secret", label: "API Secret", type: "password", required: true },
      { key: "passphrase", label: "Passphrase", type: "password", required: true },
    ],
  },
  {
    category: "cex", name: "alpaca", label: "Alpaca 美股",
    configFields: [
      { key: "base_url", label: "自定义 Base URL（可选）", type: "url", placeholder: "留空自动按模拟/实盘切换" },
    ],
    credentialFields: [
      { key: "api_key", label: "API Key ID", type: "password", required: true, placeholder: "PK..." },
      { key: "api_secret", label: "API Secret Key", type: "password", required: true },
    ],
  },
  {
    category: "cex", name: "longport", label: "LongPort 长桥（港/美股）",
    configFields: [
      { key: "base_url", label: "OpenAPI URL", type: "url", defaultValue: "https://openapi.longportapp.com" },
      { key: "region", label: "区域", type: "text", defaultValue: "hk", placeholder: "hk / sg" },
    ],
    credentialFields: [
      { key: "app_key", label: "App Key", type: "password", required: true },
      { key: "app_secret", label: "App Secret", type: "password", required: true },
      { key: "access_token", label: "Access Token", type: "password", required: true },
    ],
  },
  {
    category: "cex", name: "qmt_bridge", label: "miniQMT A 股本地桥",
    configFields: [
      { key: "base_url", label: "Bridge URL", type: "url", defaultValue: "http://127.0.0.1:18810", required: true },
      { key: "account_id", label: "资金账号（可选）", type: "text", placeholder: "默认使用桥接端当前账户" },
    ],
    credentialFields: [
      { key: "bridge_token", label: "Bridge Token（可选）", type: "password", placeholder: "与本地桥接器一致的签名口令" },
    ],
  },
  {
    category: "cex", name: "futu", label: "富途牛牛 (Futu OpenAPI)",
    configFields: [
      { key: "opend_host", label: "OpenD Host", type: "text", defaultValue: "127.0.0.1", placeholder: "127.0.0.1" },
      { key: "opend_port", label: "OpenD Port", type: "number", defaultValue: "11111", placeholder: "11111" },
      { key: "trd_market", label: "默认交易市场", type: "text", defaultValue: "HK", placeholder: "HK / US / CN" },
      { key: "rest_base_url", label: "REST 网关地址（可选）", type: "url", placeholder: "留空直连 OpenD，也可填 https://webapi.futunn.com" },
    ],
    credentialFields: [
      { key: "login_account", label: "牛牛号 / 账号（可选）", type: "text", placeholder: "本机 OpenD 已登录时可留空" },
      { key: "trd_pwd_md5", label: "交易解锁密码 MD5（实盘可选）", type: "password", placeholder: "32 位小写 MD5" },
      { key: "api_token", label: "REST Bearer Token（可选）", type: "password", placeholder: "仅走 HTTP REST 网关时填写" },
    ],
  },
];

/* ---------- Notification ---------- */

const NOTIFICATION_PROVIDERS: ProviderSchema[] = [
  {
    category: "notification", name: "telegram", label: "Telegram",
    configFields: [
      { key: "dry_run", label: "只记录不发送", type: "boolean", defaultValue: "true", hint: "打开时不向 Telegram 发消息" },
    ],
    credentialFields: [
      { key: "bot_token", label: "Bot Token", type: "password", required: true, placeholder: "123456:ABC-DEF..." },
      { key: "chat_id", label: "Chat ID", type: "text", required: true, placeholder: "-1001234567890" },
    ],
  },
  {
    category: "notification", name: "discord", label: "Discord",
    configFields: [],
    credentialFields: [
      { key: "webhook_url", label: "Webhook URL", type: "url", required: true, placeholder: "https://discord.com/api/webhooks/..." },
    ],
  },
  {
    category: "notification", name: "webhook", label: "自定义 Webhook",
    configFields: [
      { key: "url", label: "Webhook URL", type: "url", required: true, placeholder: "https://example.com/hook" },
    ],
    credentialFields: [
      { key: "auth_header", label: "Authorization（可选）", type: "password", placeholder: "Bearer ..." },
    ],
  },
  {
    category: "notification", name: "email", label: "邮件",
    configFields: [
      { key: "host", label: "SMTP 服务器", type: "text", required: true, placeholder: "smtp.gmail.com" },
      { key: "port", label: "SMTP 端口", type: "number", defaultValue: "587" },
    ],
    credentialFields: [
      { key: "username", label: "用户名", type: "text", required: true },
      { key: "password", label: "密码", type: "password", required: true },
    ],
  },
  {
    category: "notification", name: "dingtalk", label: "钉钉群机器人",
    configFields: [
      { key: "msg_type", label: "消息格式", type: "text", defaultValue: "markdown", placeholder: "markdown / text" },
    ],
    credentialFields: [
      { key: "webhook_url", label: "Webhook URL", type: "url", required: true, placeholder: "https://oapi.dingtalk.com/robot/send?access_token=..." },
      { key: "secret", label: "加签密钥（推荐）", type: "password", placeholder: "SEC..." },
    ],
  },
  {
    category: "notification", name: "wecom", label: "企业微信 (微信实时收)",
    configFields: [
      { key: "msg_type", label: "消息格式", type: "text", defaultValue: "markdown", placeholder: "markdown / text" },
    ],
    credentialFields: [
      { key: "webhook_url", label: "Webhook URL", type: "url", required: true, placeholder: "https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=..." },
    ],
  },
  {
    category: "notification", name: "wxpusher", label: "个人微信 (WxPusher)",
    configFields: [],
    credentialFields: [
      { key: "app_token", label: "App Token", type: "password", required: true, placeholder: "AT_..." },
      { key: "uid", label: "微信 UID（多个逗号分隔）", type: "text", required: true, placeholder: "UID_..." },
    ],
  },
];

/* ---------- Market Data ---------- */

const MARKET_DATA_PROVIDERS: ProviderSchema[] = [
  {
    category: "market_data", name: "kline", label: "K线数据",
    configFields: [
      { key: "symbols", label: "标的", type: "text", defaultValue: "BTC/USDT,ETH/USDT", hint: "逗号分隔" },
    ],
    credentialFields: [],
  },
  {
    category: "market_data", name: "orderbook", label: "订单簿",
    configFields: [
      { key: "symbols", label: "标的", type: "text", defaultValue: "BTC/USDT,ETH/USDT", hint: "逗号分隔" },
    ],
    credentialFields: [],
  },
  {
    category: "market_data", name: "funding", label: "资金费率",
    configFields: [
      { key: "symbols", label: "标的", type: "text", defaultValue: "BTC/USDT,ETH/USDT", hint: "逗号分隔" },
    ],
    credentialFields: [],
  },
  {
    category: "market_data", name: "oi", label: "持仓量",
    configFields: [
      { key: "symbols", label: "标的", type: "text", defaultValue: "BTC/USDT,ETH/USDT", hint: "逗号分隔" },
    ],
    credentialFields: [],
  },
  {
    category: "market_data", name: "tushare_cn", label: "沪深 A 股 · Tushare Pro",
    configFields: [
      { key: "symbols", label: "基准股票池", type: "text", defaultValue: "600519.SH,300750.SZ,688981.SH", hint: "A 股代码 (.SH / .SZ)" },
    ],
    credentialFields: [
      { key: "token", label: "Tushare Token", type: "password", placeholder: "输入 Tushare Pro Token" },
    ],
  },
  {
    category: "market_data", name: "polygon_us", label: "美股 · Polygon / Nasdaq",
    configFields: [
      { key: "symbols", label: "美股观察池", type: "text", defaultValue: "NVDA,AAPL,MSFT,TSLA,SPY", hint: "US Ticker 列表" },
    ],
    credentialFields: [
      { key: "api_key", label: "API Key", type: "password", placeholder: "Polygon.io API Key" },
    ],
  },
  {
    category: "market_data", name: "hkex_feed", label: "港股 · HKEX / Yahoo",
    configFields: [
      { key: "symbols", label: "港股观察池", type: "text", defaultValue: "00700.HK,09988.HK,03690.HK,01810.HK", hint: "HKEX 代码 (.HK)" },
    ],
    credentialFields: [],
  },
  {
    category: "market_data", name: "ths_ifind", label: "同花顺 iFinD 数据",
    configFields: [
      { key: "base_url", label: "iFinD HTTP Base URL", type: "url", defaultValue: "https://quantapi.51ifind.com" },
    ],
    credentialFields: [
      { key: "refresh_token", label: "iFinD Refresh Token", type: "password", required: true, placeholder: "超级命令客户端获取的长期 refresh_token" },
    ],
  },
];

/* ---------- Onchain ---------- */

const ONCHAIN_PROVIDERS: ProviderSchema[] = [
  {
    category: "onchain", name: "defillama", label: "DefiLlama + Mempool（免密钥）",
    configFields: [
      { key: "base_url", label: "DefiLlama Base URL", type: "url", defaultValue: "https://api.llama.fi" },
      { key: "mempool_url", label: "Mempool Base URL", type: "url", defaultValue: "https://mempool.space" },
    ],
    credentialFields: [],
  },
  {
    category: "onchain", name: "cryptoquant", label: "CryptoQuant",
    configFields: [],
    credentialFields: [
      { key: "api_key", label: "API Key", type: "password", required: true },
    ],
  },
  {
    category: "onchain", name: "glassnode", label: "Glassnode",
    configFields: [],
    credentialFields: [
      { key: "api_key", label: "API Key", type: "password", required: true },
    ],
  },
  {
    category: "onchain", name: "whale_alert", label: "Whale Alert",
    configFields: [],
    credentialFields: [
      { key: "api_key", label: "API Key", type: "password", required: true },
    ],
  },
];

/* ---------- News ---------- */

const NEWS_PROVIDERS: ProviderSchema[] = [
  {
    category: "news", name: "cls_cn", label: "东方财富 / 财联社 7×24 快讯（免密钥）",
    configFields: [
      { key: "limit", label: "每次拉取条数", type: "number", defaultValue: "25", placeholder: "25" },
    ],
    credentialFields: [],
  },
  {
    category: "news", name: "crypto_rss", label: "CoinTelegraph 加密快讯 RSS（免密钥）",
    configFields: [
      { key: "feed_url", label: "RSS Feed URL", type: "url", defaultValue: "https://cointelegraph.com/rss" },
      { key: "limit", label: "每次拉取条数", type: "number", defaultValue: "20", placeholder: "20" },
    ],
    credentialFields: [],
  },
  {
    category: "news", name: "finnhub", label: "Finnhub 美股新闻",
    configFields: [],
    credentialFields: [
      { key: "api_key", label: "API Key", type: "password", required: true, placeholder: "Finnhub Free 60/min Token" },
    ],
  },
  {
    category: "news", name: "tiingo", label: "Tiingo News",
    configFields: [],
    credentialFields: [
      { key: "api_key", label: "API Token", type: "password", required: true },
    ],
  },
  {
    category: "news", name: "cryptocompare_news", label: "CryptoCompare News",
    configFields: [],
    credentialFields: [
      { key: "api_key", label: "API Key", type: "password", required: true },
    ],
  },
  {
    category: "news", name: "cryptopanic", label: "CryptoPanic",
    configFields: [],
    credentialFields: [
      { key: "api_key", label: "API Key", type: "password", required: true },
    ],
  },
];

/* ---------- Social ---------- */

const SOCIAL_PROVIDERS: ProviderSchema[] = [
  {
    category: "social", name: "fear_greed", label: "恐慌与贪婪指数（免密钥）",
    configFields: [
      { key: "limit", label: "历史天数", type: "number", defaultValue: "7", placeholder: "7" },
    ],
    credentialFields: [],
  },
  {
    category: "social", name: "x", label: "X",
    configFields: [],
    credentialFields: [
      { key: "api_key", label: "Bearer Token", type: "password", required: true, placeholder: "AAAA..." },
    ],
  },
  {
    category: "social", name: "cryptocompare_social", label: "CryptoCompare Social",
    configFields: [],
    credentialFields: [
      { key: "api_key", label: "API Key", type: "password", required: true },
    ],
  },
  {
    category: "social", name: "lunarcrush", label: "LunarCrush",
    configFields: [],
    credentialFields: [
      { key: "api_key", label: "API Key", type: "password", required: true },
    ],
  },
];

/* ---------- DEX ---------- */

const DEX_PROVIDERS: ProviderSchema[] = [
  {
    category: "dex", name: "hyperliquid", label: "Hyperliquid（公开行情免密钥）",
    configFields: [
      { key: "base_url", label: "Base URL", type: "url", defaultValue: "https://api.hyperliquid.xyz" },
    ],
    credentialFields: [
      { key: "private_key", label: "Private Key（仅链上下单时填写）", type: "password", placeholder: "留空即可连接公开行情与深度" },
    ],
  },
  {
    category: "dex", name: "dydx", label: "dYdX",
    configFields: [],
    credentialFields: [
      { key: "private_key", label: "Private Key", type: "password", required: true },
    ],
  },
  {
    category: "dex", name: "gmx", label: "GMX",
    configFields: [],
    credentialFields: [
      { key: "private_key", label: "Private Key", type: "password", required: true },
    ],
  },
];

/* ---------- 汇总 ---------- */

export const ALL_PROVIDER_SCHEMAS: ProviderSchema[] = [
  ...LLM_PROVIDERS,
  ...CEX_PROVIDERS,
  ...NOTIFICATION_PROVIDERS,
  ...MARKET_DATA_PROVIDERS,
  ...ONCHAIN_PROVIDERS,
  ...NEWS_PROVIDERS,
  ...SOCIAL_PROVIDERS,
  ...DEX_PROVIDERS,
];

/** 按 category 分组 */
export function providersByCategory(category: string): ProviderSchema[] {
  return ALL_PROVIDER_SCHEMAS.filter((s) => s.category === category);
}

/** 按 category + name 查找 */
export function findProviderSchema(category: string, name: string): ProviderSchema | undefined {
  return ALL_PROVIDER_SCHEMAS.find((s) => s.category === category && s.name === name);
}

/** 分类中文名 */
export const CATEGORY_LABELS: Record<string, string> = {
  llm: "模型",
  cex: "交易所",
  dex: "DEX",
  notification: "通知",
  market_data: "行情",
  onchain: "链上",
  news: "新闻",
  social: "社交",
};

/** 连接页分组。外部账号只从这里进入。 */
export const CONNECTION_GROUPS: { id: string; label: string; categories: string[] }[] = [
  { id: "trade", label: "交易", categories: ["cex", "dex"] },
  { id: "market", label: "行情", categories: ["market_data"] },
  { id: "feed", label: "消息", categories: ["social", "news"] },
  { id: "chain", label: "链上", categories: ["onchain"] },
  { id: "notify", label: "通知", categories: ["notification"] },
  { id: "model", label: "模型", categories: ["llm"] },
];

export interface ConnectionMeta {
  purpose: string;
  href?: string;
  hrefLabel?: string;
}

/** 需要跳到对方平台、或一句话说明用途的连接。其余用分组默认说明。 */
export const CONNECTION_META: Record<string, ConnectionMeta> = {
  "cex/binance": {
    purpose: "按币安现货模拟盘文档：登录主站后进 Demo Trading，在 API Key Management 创建密钥。请求把 https://api.binance.com/api 换成 https://demo-api.binance.com/api。两套密钥不能混用。只开交易，不要开提现。",
    href: "https://demo.binance.com/en/my/settings/api-management",
    hrefLabel: "去模拟盘 API 管理",
  },
  "cex/okx": {
    purpose: "OKX 账户。创建密钥时记下 Passphrase。",
    href: "https://www.okx.com/account/my-api",
    hrefLabel: "去 OKX 创建密钥",
  },
  "cex/bybit": {
    purpose: "Bybit 账户。只开交易权限。",
    href: "https://www.bybit.com/app/user/api-management",
    hrefLabel: "去 Bybit 创建密钥",
  },
  "cex/bitget": {
    purpose: "Bitget 账户。创建密钥时记下 Passphrase。",
    href: "https://www.bitget.com/account/newapi",
    hrefLabel: "去 Bitget 创建密钥",
  },
  "cex/alpaca": {
    purpose: "云端美股与 ETF 免费实时模拟盘（Paper）及实盘通道，0 佣金自动化下单与持仓同步。",
    href: "https://app.alpaca.markets/paper/dashboard/overview",
    hrefLabel: "去 Alpaca 免费开模拟盘",
  },
  "cex/longport": {
    purpose: "长桥证券 OpenAPI，支持港股（.HK）、美股与中华通实时报单与持仓对账。",
    href: "https://open.longportapp.com/",
    hrefLabel: "去 LongPort 开发者后台",
  },
  "cex/qmt_bridge": {
    purpose: "A 股个人实盘通常不对外部直接开放 API；仅在券商合规开通 miniQMT 后，通过本机 Bridge 桥接下单。",
  },
  "cex/futu": {
    purpose: "富途牛牛 / moomoo OpenAPI，支持港股、美股与 A 股通免费模拟盘与实盘，支持 Docker 一键部署 FutuOpenD。",
    href: "https://openapi.futunn.com/futu-api-doc/",
    hrefLabel: "查看富途 OpenAPI 文档",
  },
  "market_data/ths_ifind": {
    purpose: "同花顺 iFinD 官方 HTTP 数据接口（quantapi.51ifind.com）：提供 A 股高频分钟线、财务与 EDB 宏观数据（仅行情数据，不含下单）。",
    href: "https://quantapi.51ifind.com/",
    hrefLabel: "前往 iFinD 开发者后台",
  },
  "dex/hyperliquid": {
    purpose: "Hyperliquid 永续 DEX 公共行情与深度免密钥即连；仅链上实盘签名下单时才需填写独立子钱包私钥。",
    href: "https://app.hyperliquid.xyz/API",
    hrefLabel: "打开 Hyperliquid",
  },
  "dex/dydx": {
    purpose: "dYdX 钱包私钥。拿到私钥就能动这笔钱。",
    href: "https://dydx.trade/",
    hrefLabel: "打开 dYdX",
  },
  "dex/gmx": {
    purpose: "GMX 钱包私钥。拿到私钥就能动这笔钱。",
    href: "https://app.gmx.io/",
    hrefLabel: "打开 GMX",
  },
  "social/fear_greed": {
    purpose: "Alternative.me 全球加密市场恐慌与贪婪指数，免密钥零配置实时接入情绪与热点面板。",
    href: "https://alternative.me/crypto/fear-and-greed-index/",
    hrefLabel: "查看官方指数",
  },
  "social/x": {
    purpose: "读取帖子。在开发者平台申请只读的 Bearer Token。",
    href: "https://developer.x.com/",
    hrefLabel: "去 X 开发者平台",
  },
  "social/lunarcrush": {
    purpose: "币种社交热度。没有 X 密钥时可以先用这一路。",
    href: "https://lunarcrush.com/developers",
    hrefLabel: "去 LunarCrush 取 Key",
  },
  "social/cryptocompare_social": {
    purpose: "CryptoCompare 社交统计。",
    href: "https://www.cryptocompare.com/cryptopian/api-keys",
    hrefLabel: "去 CryptoCompare 取 Key",
  },
  "news/cls_cn": {
    purpose: "东方财富 / 财联社 7×24 A股、港股与全球宏观实时快讯，免密钥零配置即开即用。",
    href: "https://kuaixun.eastmoney.com/",
    hrefLabel: "查看 7×24 快讯",
  },
  "news/crypto_rss": {
    purpose: "CoinTelegraph 官方 RSS 2.0 全球加密快讯流，免密钥零配置实时抓取进入热点与投研。",
    href: "https://cointelegraph.com/",
    hrefLabel: "查看 CoinTelegraph",
  },
  "news/finnhub": {
    purpose: "Finnhub 美股公司公告与财经新闻流（免费档 60 次/分钟）。",
    href: "https://finnhub.io/dashboard",
    hrefLabel: "去 Finnhub 免费拿 Key",
  },
  "news/tiingo": {
    purpose: "Tiingo 美股新闻聚合与情绪情报。",
    href: "https://www.tiingo.com/account/api/token",
    hrefLabel: "去 Tiingo 取 Token",
  },
  "news/cryptocompare_news": {
    purpose: "CryptoCompare 新闻。",
    href: "https://www.cryptocompare.com/cryptopian/api-keys",
    hrefLabel: "去 CryptoCompare 取 Key",
  },
  "news/cryptopanic": {
    purpose: "CryptoPanic 新闻流。",
    href: "https://cryptopanic.com/developers/api/",
    hrefLabel: "去 CryptoPanic 取 Key",
  },
  "onchain/defillama": {
    purpose: "DefiLlama 全链 TVL 与 Mempool.space 比特币链上手续费/拥堵度公共数据源，免密钥即开即用。",
    href: "https://defillama.com/",
    hrefLabel: "查看 DefiLlama",
  },
  "onchain/whale_alert": {
    purpose: "大额转账。三个链上来源至少配一个。",
    href: "https://whale-alert.io/",
    hrefLabel: "去 Whale Alert",
  },
  "onchain/glassnode": {
    purpose: "链上指标，例如 SOPR。",
    href: "https://studio.glassnode.com/settings/api",
    hrefLabel: "去 Glassnode",
  },
  "onchain/cryptoquant": {
    purpose: "交易所流入流出等链上数据。",
    href: "https://cryptoquant.com/mypage/api",
    hrefLabel: "去 CryptoQuant",
  },
  "notification/telegram": {
    purpose: "把告警发到一个群。默认只记录，不真正发送。",
    href: "https://t.me/BotFather",
    hrefLabel: "去 BotFather",
  },
  "notification/discord": {
    purpose: "把告警发到一个 Discord 频道。",
    href: "https://discord.com/developers/applications",
    hrefLabel: "去 Discord 开发者平台",
  },
  "notification/webhook": {
    purpose: "把告警 POST 到你自己的地址。",
  },
  "notification/email": {
    purpose: "用 SMTP 发告警邮件。",
  },
  "notification/dingtalk": {
    purpose: "把策略命中与熔断通知推到钉钉群，支持 SEC 加签。",
    href: "https://open.dingtalk.com/document/robots/custom-robot-access",
    hrefLabel: "查看钉钉机器人文档",
  },
  "notification/wecom": {
    purpose: "企业微信群机器人（个人普通微信可直接实时收群提醒）。",
    href: "https://developer.work.weixin.qq.com/document/path/91770",
    hrefLabel: "查看企业微信文档",
  },
  "notification/wxpusher": {
    purpose: "个人微信服务号推送通道，关注后用 UID 即可接收提醒。",
    href: "https://wxpusher.zjiecode.com/admin/",
    hrefLabel: "打开 WxPusher 控制台",
  },
  "llm/openai": {
    purpose: "研究用的模型。",
    href: "https://platform.openai.com/api-keys",
    hrefLabel: "去 OpenAI 取 Key",
  },
  "llm/anthropic": {
    purpose: "研究用的模型。",
    href: "https://console.anthropic.com/settings/keys",
    hrefLabel: "去 Anthropic 取 Key",
  },
  "llm/deepseek": {
    purpose: "研究用的模型。",
    href: "https://platform.deepseek.com/api_keys",
    hrefLabel: "去 DeepSeek 取 Key",
  },
  "llm/ollama": {
    purpose: "本机模型，不需要密钥。先在这台机器上启动 Ollama。",
    href: "https://ollama.com/download",
    hrefLabel: "下载 Ollama",
  },
  "llm/qwen": {
    purpose: "通义千问。",
    href: "https://bailian.console.aliyun.com/",
    hrefLabel: "去阿里云取 Key",
  },
  "llm/zhipu": {
    purpose: "智谱 GLM。",
    href: "https://open.bigmodel.cn/usercenter/apikeys",
    hrefLabel: "去智谱取 Key",
  },
  "llm/moonshot": {
    purpose: "Kimi / Moonshot。",
    href: "https://platform.moonshot.cn/console/api-keys",
    hrefLabel: "去 Moonshot 取 Key",
  },
  "llm/gemini": {
    purpose: "Google Gemini。",
    href: "https://aistudio.google.com/apikey",
    hrefLabel: "去 Google AI Studio",
  },
  "llm/groq": {
    purpose: "Groq 上的开源模型。",
    href: "https://console.groq.com/keys",
    hrefLabel: "去 Groq 取 Key",
  },
  "llm/azure_openai": {
    purpose: "Azure 上的 OpenAI 部署。Endpoint 和部署名都要填。",
    href: "https://portal.azure.com/",
    hrefLabel: "打开 Azure 门户",
  },
  "llm/xai_grok": {
    purpose: "xAI 官方 Grok API（支持 grok-3 / grok-3-mini），与 OpenAI 协议兼容。",
    href: "https://console.x.ai/",
    hrefLabel: "去 xAI Console 取 Key",
  },
  "llm/openrouter": {
    purpose: "支持 OAuth 一键登录授权，单个连接解锁 OpenAI / Claude / Gemini / Grok / DeepSeek 全模型。",
    href: "https://openrouter.ai/keys",
    hrefLabel: "打开 OpenRouter",
  },
  "llm/local_bridge": {
    purpose: "桥接本机已登录运行的兼容网关或代理（LiteLLM / OneAPI / 本地端口），支持免密钥。",
  },
  "market_data/kline": { purpose: "配置 Crypto K线采集池；健康检查探测公开交易所行情接口。" },
  "market_data/orderbook": { purpose: "订阅实时订单簿深度；解锁操纵雷达 L1 盘口异动校验。" },
  "market_data/funding": { purpose: "采集永续资金费率；解锁全市场「费率挤压」扫描榜。" },
  "market_data/oi": { purpose: "监控全网未平仓合约变化，识别主力增减仓趋势。" },
  "market_data/tushare_cn": { purpose: "接入沪深 A 股日线与财务行情；解锁顶栏「A股」全市场机会扫描与 T+1 回测。" },
  "market_data/polygon_us": { purpose: "接入 NASDAQ / NYSE 美股实时行情；解锁顶栏「美股」放量突破扫描与策略回测。" },
  "market_data/hkex_feed": { purpose: "接入港股主板与科技股行情（100股/手、T+0）；解锁顶栏「港股」扫描与 AI 投研。" },
};