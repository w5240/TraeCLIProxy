const path = require('path');

/**
 * 从模型返回的文本中提取 JSON 工具调用指令
 *
 * 模型输出可能是：
 *   - {"tool":"LS","args":{"path":"..."}}
 *   - {"tools":[{"tool":"LS","args":{...}},{"tool":"Read","args":{...}}]}
 *   - {"done":true,"content":"..."}
 *   - ```json\n{...}\n``` （兜底）
 *
 * 返回：
 *   - { type: 'tool', tool: 'LS', args: { path: '...' } }
 *   - { type: 'tools', tools: [{ tool: 'LS', args: {...} }, ...] }
 *   - { type: 'done', content: '...' }
 *   - { type: 'text', content: '...' }  // 无法解析为 JSON 的纯文本
 */
function parseToolCall(rawText, cwd) {
  let text = rawText.trim();

  // 兜底：去掉 ```json 包裹
  if (text.startsWith('```')) {
    const match = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (match) text = match[1].trim();
  }

  // 尝试解析为 JSON
  try {
    const obj = JSON.parse(text);

    if (obj.done !== undefined) {
      return { type: 'done', content: obj.content || '' };
    }

    if (obj.tools && Array.isArray(obj.tools)) {
      return {
        type: 'tools',
        tools: obj.tools.map(t => normalizeToolCall(t, cwd)),
      };
    }

    if (obj.tool && obj.args) {
      return normalizeToolCall({ type: 'tool', ...obj }, cwd);
    }

    return { type: 'text', content: text };
  } catch {
    // JSON 解析失败，尝试提取 JSON 子串
    const extracted = extractJSON(text);
    if (extracted) {
      return parseToolCall(extracted, cwd);
    }
    return { type: 'text', content: text };
  }
}

/**
 * 正则提取第一个 JSON 对象
 */
function extractJSON(text) {
  // 尝试提取 {...}
  const match = text.match(/\{[\s\S]*\}/);
  return match ? match[0] : null;
}

/**
 * 标准化工具调用：处理相对路径、参数类型
 */
function normalizeToolCall(raw, cwd) {
  const args = { ...raw.args };
  const cwdDir = cwd || process.cwd();

  // 处理 path 参数：相对路径 → 绝对路径
  if (typeof args.path === 'string' && !args.path.startsWith('/')) {
    args.path = path.resolve(cwdDir, args.path);
  }

  // 处理 pattern 参数（Grep 用）
  if (typeof args.path === 'string' && args.path.startsWith('./')) {
    args.path = path.resolve(cwdDir, args.path);
  }

  return {
    type: raw.type || 'tool',
    tool: raw.tool,
    args,
  };
}

/**
 * 构建工具调用的系统提示词
 */
function buildToolSystemPrompt(tools) {
  const toolDescs = tools.map(t => {
    const params = Object.entries(t.function.parameters?.properties || {})
      .map(([k, v]) => `${k}(${v.type || 'string'})`)
      .join(', ');
    return `- ${t.function.name}(${params}): ${t.function.description || ''}`;
  }).join('\n');

  return `你是一个工具调用代理。你的任务是根据用户请求，决定是否需要调用工具，并返回 JSON 格式的结果。

## 可用工具
${toolDescs}

## 返回格式（严格遵守）
如果不需要工具，直接返回：
{"done": true, "content": "你的回答"}

如果需要调用工具，返回：
{"tool": "工具名", "args": {"参数名": "参数值"}}

如果需要同时调用多个工具，返回：
{"tools": [{"tool": "工具名", "args": {"参数名": "参数值"}}, ...]}

## 重要规则
- 只返回 JSON，不要任何其他文字
- 不要用 \`\`\`json 包裹
- 不要执行工具，只返回 JSON 指令
- 不要在 JSON 中添加注释
- 如果工具返回的结果已经足够回答用户问题，直接返回 {"done": true, "content": "你的回答"}，不要再调用工具`;
}

module.exports = { parseToolCall, buildToolSystemPrompt };