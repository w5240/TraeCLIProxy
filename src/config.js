require('dotenv').config();

const AVAILABLE_MODELS = [
  // 1M 上下文窗口
  { id: 'Doubao-Seed-Evolving', context_window: 1048576 },
  { id: 'GLM-5.2', context_window: 1048576 },
  { id: 'MiniMax-M3', context_window: 1048576 },
  { id: 'Qwen3.8-Max', context_window: 1048576 },
  { id: 'DeepSeek-V4-Pro', context_window: 1048576 },
  { id: 'DeepSeek-V4-Flash', context_window: 1048576 },
  { id: 'DeepSeek-V4-Flash 正式版', context_window: 1048576 },
  // 256K
  { id: 'Doubao-Seed-2.1-Pro', context_window: 262144 },
  { id: 'Doubao-Seed-2.1-Turbo', context_window: 262144 },
  { id: 'Doubao-Seed-2.0-Code', context_window: 262144 },
  { id: 'Doubao-Seed-Code', context_window: 262144 },
  { id: 'Kimi-K2.7-Code', context_window: 262144 },
  // 200K
  { id: 'GLM-5.1', context_window: 204800 },
  { id: 'MiniMax-M2.7', context_window: 204800 },
  // 128K
  { id: 'GLM-5V-Turbo', context_window: 131072 },
  { id: 'GLM-5', context_window: 131072 },
  { id: 'GLM-5-Turbo', context_window: 131072 },
  { id: 'Qwen3.7-Plus', context_window: 131072 },
];

// 禁用所有工具，确保 CLI 只做纯文本输出
const DISALLOWED_TOOLS = [
  'Bash', 'Edit', 'Write', 'MultiEdit', 'Read', 'Glob', 'Grep', 'LS',
  'WebFetch', 'WebSearch', 'Task', 'TaskCreate', 'TaskList', 'TaskGet', 'TaskUpdate',
  'Skill', 'AskUserQuestion', 'NotifyUser', 'RunCommand', 'DeleteFile',
];

module.exports = {
  port: process.env.PORT || 3000,
  traeCliPath: process.env.TRAE_CLI_PATH || 'traecli',
  defaultModel: process.env.DEFAULT_MODEL || 'GLM-5.2',
  timeout: parseInt(process.env.TIMEOUT) || 120000,
  maxConcurrency: parseInt(process.env.MAX_CONCURRENCY) || 12,
  traeToken: process.env.TRAECLI_PERSONAL_ACCESS_TOKEN || '',
  traeHost: process.env.TRAECLI_HOST || '',
  apiKey: process.env.API_KEY || '',
  availableModels: AVAILABLE_MODELS,
  disallowedTools: DISALLOWED_TOOLS,
};