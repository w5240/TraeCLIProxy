const express = require('express');
const { handleChatCompletion } = require('./openai-adapter');
const { callTraeCliStream } = require('./cli-handler');
const { buildPrompt } = require('./openai-adapter');
const { parseToolCall } = require('./tool-call-parser');
const config = require('./config');

const app = express();

// CORS
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-api-key, x-request-id');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

app.use(express.json({ limit: '10mb' }));

// API Key 认证中间件
app.use('/v1', (req, res, next) => {
  if (!config.apiKey) return next();
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (token !== config.apiKey) {
    return res.status(401).json({
      error: { message: 'API Key 无效', type: 'authentication_error' }
    });
  }
  next();
});

// 健康检查
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 模型列表
app.get('/v1/models', (req, res) => {
  res.json({
    object: 'list',
    data: config.availableModels.map(m => ({
      id: m.id, object: 'model', owned_by: 'trae',
      context_window: m.context_window,
    })),
  });
});

// 聊天补全
app.post('/v1/chat/completions', async (req, res) => {
  try {
    const { messages, model, stream } = req.body;

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({
        error: { message: 'messages 是必需的且不能为空', type: 'invalid_request_error' }
      });
    }

    if (model && !config.availableModels.some(m => m.id === model)) {
      return res.status(400).json({
        error: {
          message: `模型 "${model}" 不可用。可用模型: ${config.availableModels.map(m => m.id).join(', ')}`,
          type: 'invalid_request_error'
        }
      });
    }

    if (stream) {
      return handleStreamRequest(req, res);
    }

    const response = await handleChatCompletion(req.body);
    res.json(response);
  } catch (error) {
    handleError(res, error);
  }
});

// SSE 流式响应
async function handleStreamRequest(req, res) {
  const { messages, model, tools } = req.body;
  const modelName = model || config.defaultModel;

  // 工具调用模式：流式不支持 tool_calls 增量，回退到非流式
  if (tools && tools.length > 0) {
    try {
      const response = await handleChatCompletion({ ...req.body, stream: false });
      return res.json(response);
    } catch (error) {
      return handleError(res, error);
    }
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const chatId = `chatcmpl-${Date.now()}`;
  const created = Math.floor(Date.now() / 1000);

  try {
    const prompt = buildPrompt(messages);

    // 发送 role chunk
    const roleChunk = {
      id: chatId, object: 'chat.completion.chunk', created, model: modelName,
      choices: [{ index: 0, delta: { role: 'assistant' }, finish_reason: null }],
    };
    res.write(`data: ${JSON.stringify(roleChunk)}\n\n`);

    // 实时推送增量内容
    await callTraeCliStream(prompt, {
      model: modelName,
      onChunk: (text) => {
        const chunk = {
          id: chatId, object: 'chat.completion.chunk', created, model: modelName,
          choices: [{ index: 0, delta: { content: text }, finish_reason: null }],
        };
        res.write(`data: ${JSON.stringify(chunk)}\n\n`);
      },
    });

    // 发送结束 chunk
    const finishChunk = {
      id: chatId, object: 'chat.completion.chunk', created, model: modelName,
      choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    };
    res.write(`data: ${JSON.stringify(finishChunk)}\n\n`);
    res.write('data: [DONE]\n\n');
    res.end();
  } catch (error) {
    const errorChunk = {
      error: { message: error.message || '内部错误', type: 'internal_error' }
    };
    res.write(`data: ${JSON.stringify(errorChunk)}\n\n`);
    res.write('data: [DONE]\n\n');
    res.end();
  }
}

function handleError(res, error) {
  const message = error.message || '内部错误';

  if (message.includes('超时')) {
    return res.status(504).json({
      error: { message, type: 'timeout_error' }
    });
  }

  if (message.includes('模型') || message.includes('不可用') || message.includes('not found')) {
    return res.status(400).json({
      error: { message, type: 'invalid_request_error' }
    });
  }

  if (message.includes('登录') || message.includes('认证') || message.includes('auth')) {
    return res.status(401).json({
      error: { message: 'Trae CLI 未登录，请先执行 traecli login', type: 'authentication_error' }
    });
  }

  console.error('[API] 错误:', error);
  res.status(500).json({
    error: { message, type: 'internal_error' }
  });
}

// 全局错误处理
app.use((err, req, res, next) => {
  console.error('[Server] 未捕获错误:', err);
  res.status(500).json({ error: { message: '服务器内部错误', type: 'internal_error' } });
});

module.exports = app;