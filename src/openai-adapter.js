const crypto = require('crypto');
const { callTraeCli, callTraeCliStream, getOrCreateSession } = require('./cli-handler');
const { parseToolCall, buildToolSystemPrompt } = require('./tool-call-parser');
const config = require('./config');

// 会话映射：conversationId → sessionId
const conversationSessions = new Map();

function getSessionId(conversationId) {
  if (!conversationId) return null;
  if (!conversationSessions.has(conversationId)) {
    const sessionId = `proxy-${conversationId.slice(0, 8)}-${Date.now()}`;
    conversationSessions.set(conversationId, sessionId);
    getOrCreateSession(sessionId);
  }
  return conversationSessions.get(conversationId);
}

/**
 * 构建 prompt
 * - 有 tools 时：工具调用模式
 * - 无 tools 时：纯文本模式
 */
function buildPrompt(messages, tools) {
  if (tools && tools.length > 0) {
    return buildToolPrompt(messages, tools);
  }
  return buildPlainPrompt(messages);
}

/**
 * 纯文本模式 prompt
 */
function buildPlainPrompt(messages) {
  const parts = ['[系统指令] 你是一个纯文本助手，只能通过文字回复。不要使用任何工具、不要执行任何操作、不要读写文件。'];

  for (const msg of messages) {
    const roleMap = { system: '[系统指令]', user: '[用户]', assistant: '[助手]' };
    const role = roleMap[msg.role] || '[消息]';
    parts.push(`${role} ${msg.content}`);
  }

  return parts.join('\n\n');
}

/**
 * 工具调用模式 prompt
 */
function buildToolPrompt(messages, tools) {
  const systemPrompt = buildToolSystemPrompt(tools);
  const parts = [systemPrompt];

  for (const msg of messages) {
    switch (msg.role) {
      case 'system':
        parts.push(`[系统] ${msg.content}`);
        break;
      case 'user':
        parts.push(`[用户] ${msg.content}`);
        break;
      case 'assistant': {
        if (msg.tool_calls) {
          // 模型返回了工具调用
          const calls = msg.tool_calls.map(tc =>
            `调用 ${tc.function.name}(${tc.function.arguments})`
          ).join('\n');
          parts.push(`[助手] ${calls}`);
        } else if (msg.content) {
          parts.push(`[助手] ${msg.content}`);
        }
        break;
      }
      case 'tool': {
        // 工具调用结果
        parts.push(`[工具结果] ${msg.tool_call_id}: ${msg.content}`);
        break;
      }
      default:
        parts.push(`[${msg.role}] ${msg.content}`);
    }
  }

  return parts.join('\n\n');
}

/**
 * 聊天补全（非流式）
 */
async function handleChatCompletion(reqBody) {
  const { messages, model, tools, stream = false, user } = reqBody;

  // 模型校验
  const modelName = model || config.defaultModel;
  if (!config.availableModels.some(m => m.id === modelName)) {
    throw new Error(`模型 "${modelName}" 不可用。可用模型: ${config.availableModels.map(m => m.id).join(', ')}`);
  }

  // 会话管理
  const conversationId = user || (messages.length > 0 ? hashMessages(messages) : null);
  const sessionId = getSessionId(conversationId);

  const prompt = buildPrompt(messages, tools);

  if (stream) {
    return handleStreamCompletion(prompt, modelName, sessionId, tools, messages);
  }

  const { content, usage } = await callTraeCli(prompt, { model: modelName, sessionId });

  // 工具调用模式：解析响应
  if (tools && tools.length > 0) {
    const parsed = parseToolCall(content);
    if (parsed.type === 'tool') {
      return buildToolCallResponse(modelName, [parsed], usage);
    }
    if (parsed.type === 'tools') {
      return buildToolCallResponse(modelName, parsed.tools, usage);
    }
    if (parsed.type === 'done') {
      return buildResponse(modelName, parsed.content, usage);
    }
  }

  return buildResponse(modelName, content, usage);
}

/**
 * 流式聊天补全
 */
async function handleStreamCompletion(prompt, modelName, sessionId, tools, messages) {
  const chunks = [];
  await callTraeCliStream(prompt, {
    model: modelName,
    sessionId,
    onChunk: (text) => chunks.push(text),
  });

  const content = chunks.join('');

  if (tools && tools.length > 0) {
    const parsed = parseToolCall(content);
    if (parsed.type === 'tool') {
      return buildToolCallResponse(modelName, [parsed], null);
    }
    if (parsed.type === 'tools') {
      return buildToolCallResponse(modelName, parsed.tools, null);
    }
    if (parsed.type === 'done') {
      return buildResponse(modelName, parsed.content, null);
    }
  }

  return buildResponse(modelName, content, null);
}

/**
 * 构建 OpenAI 格式的 tool_calls 响应
 */
function buildToolCallResponse(modelName, tools, usage) {
  const toolCalls = tools.map((t, i) => ({
    index: i,
    id: `call_${Date.now()}_${i}`,
    type: 'function',
    function: {
      name: t.tool,
      arguments: JSON.stringify(t.args),
    },
  }));

  return {
    id: `chatcmpl-${Date.now()}`,
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model: modelName,
    choices: [{
      index: 0,
      message: {
        role: 'assistant',
        content: null,
        tool_calls: toolCalls,
      },
      finish_reason: 'tool_calls',
    }],
    usage: usage || { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
  };
}

/**
 * 构建纯文本响应
 */
function buildResponse(modelName, content, usage) {
  return {
    id: `chatcmpl-${Date.now()}`,
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model: modelName,
    choices: [{
      index: 0,
      message: { role: 'assistant', content },
      finish_reason: 'stop',
    }],
    usage: usage || { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
  };
}

function hashMessages(messages) {
  return crypto.createHash('md5').update(JSON.stringify(messages)).digest('hex').slice(0, 12);
}

module.exports = { handleChatCompletion, buildPrompt };