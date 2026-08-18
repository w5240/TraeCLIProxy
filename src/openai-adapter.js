const crypto = require('crypto');
const { callTraeCli, callTraeCliStream, getOrCreateSession } = require('./cli-handler');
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
 * 构建纯文本 prompt，注入工具禁用指令
 */
function buildPrompt(messages) {
  const parts = ['[系统指令] 你是一个纯文本助手，只能通过文字回复。不要使用任何工具、不要执行任何操作、不要读写文件。'];

  for (const msg of messages) {
    const roleMap = { system: '[系统指令]', user: '[用户]', assistant: '[助手]' };
    const role = roleMap[msg.role] || '[消息]';
    if (msg.role === 'system') {
      parts.push(`${role} ${msg.content}`);
    } else {
      parts.push(`${role} ${msg.content}`);
    }
  }

  return parts.join('\n\n');
}

/**
 * 非流式聊天补全
 */
async function handleChatCompletion(reqBody) {
  const { messages, model, stream = false, user } = reqBody;

  // 模型校验
  const modelName = model || config.defaultModel;
  if (!config.availableModels.some(m => m.id === modelName)) {
    throw new Error(`模型 "${modelName}" 不可用。可用模型: ${config.availableModels.map(m => m.id).join(', ')}`);
  }

  // 会话管理
  const conversationId = user || (messages.length > 0 ? hashMessages(messages) : null);
  const sessionId = getSessionId(conversationId);

  const prompt = buildPrompt(messages);

  if (stream) {
    return handleStreamCompletion(prompt, modelName, sessionId);
  }

  const { content, usage } = await callTraeCli(prompt, { model: modelName, sessionId });

  return buildResponse(modelName, content, usage);
}

/**
 * 流式聊天补全
 */
async function handleStreamCompletion(prompt, modelName, sessionId) {
  const chunks = [];
  await callTraeCliStream(prompt, {
    model: modelName,
    sessionId,
    onChunk: (text) => chunks.push(text),
  });

  const content = chunks.join('');
  return buildResponse(modelName, content, null);
}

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