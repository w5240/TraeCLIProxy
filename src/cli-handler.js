const { spawn } = require('child_process');
const config = require('./config');

// 并发限制 —— traecli 官方未公布最大并发数，保守限制
let running = 0;
const pending = [];

function acquire() {
  if (running < config.maxConcurrency) {
    running++;
    return Promise.resolve();
  }
  return new Promise(resolve => pending.push(resolve));
}

function release() {
  running--;
  if (pending.length > 0) {
    running++;
    pending.shift()();
  }
}

// 会话存储 —— 映射 sessionId → 是否已有上下文
const sessions = new Map();

function getOrCreateSession(sessionId) {
  if (!sessionId) return null;
  if (!sessions.has(sessionId)) {
    sessions.set(sessionId, { created: Date.now() });
  }
  return sessions.get(sessionId);
}

/**
 * 非流式调用
 */
function callTraeCli(prompt, options = {}) {
  return acquire().then(() =>
    _callTraeCli(prompt, options).finally(release)
  );
}

async function _callTraeCli(prompt, options = {}) {
  const { model = config.defaultModel, timeout = config.timeout, sessionId } = options;

  const args = ['--print', '--json'];

  args.push('-c', `model.name=${model}`);

  // 禁用所有工具，确保纯文本输出
  for (const tool of config.disallowedTools) {
    args.push('--disallowed-tool', tool);
  }

  // 会话管理
  if (sessionId) {
    args.push('--session-id', sessionId);
  }

  args.push('-p', prompt);

  console.log(`[CLI] traecli ${args.join(' ')}`);

  return new Promise((resolve, reject) => {
    const child = spawn(config.traeCliPath, args, {
      env: process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (data) => { stdout += data.toString(); });
    child.stderr.on('data', (data) => { stderr += data.toString(); });

    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error(`CLI 超时 (${timeout}ms)`));
    }, timeout);

    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) {
        try {
          const result = JSON.parse(stdout);
          if (result.error) {
            reject(new Error(typeof result.error === 'string' ? result.error : JSON.stringify(result.error)));
          } else if (result.message && result.message.content !== undefined) {
            const usage = result.message.response_meta?.usage || null;
            resolve({ content: result.message.content, usage });
          } else {
            reject(new Error('CLI 返回了意外的 JSON 格式'));
          }
        } catch (e) {
          // JSON 解析失败，返回原始文本
          resolve({ content: stdout.trim(), usage: null });
        }
      } else {
        const errMsg = stderr || stdout || '未知错误';
        reject(new Error(`CLI 退出码 ${code}: ${errMsg.slice(0, 500)}`));
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(new Error(`启动 CLI 失败: ${err.message}`));
    });
  });
}

/**
 * 流式调用 —— 返回一个 EventEmitter 风格的 Readable 或者使用回调
 * 使用 --output-format stream-json --include-partial-messages
 */
function callTraeCliStream(prompt, options = {}) {
  return acquire().then(() =>
    new Promise((resolve, reject) => {
    const { model = config.defaultModel, timeout = config.timeout, sessionId } = options;

    const args = ['--print', '--output-format', 'stream-json', '--include-partial-messages'];

    args.push('-c', `model.name=${model}`);

    for (const tool of config.disallowedTools) {
      args.push('--disallowed-tool', tool);
    }

    if (sessionId) {
      args.push('--session-id', sessionId);
    }

    args.push('-p', prompt);

    console.log(`[CLI-STREAM] traecli ${args.join(' ')}`);

    const child = spawn(config.traeCliPath, args, {
      env: process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stderr = '';
    let fullContent = '';

    child.stderr.on('data', (data) => { stderr += data.toString(); });

    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error(`CLI 流式超时 (${timeout}ms)`));
    }, timeout);

    // 逐行解析 JSON 流
    let buffer = '';
    child.stdout.on('data', (data) => {
      buffer += data.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop(); // 保留不完整的行

      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const parsed = JSON.parse(line);

          // stream_event 增量内容
          if (parsed.type === 'stream_event' && parsed.delta?.content) {
            fullContent += parsed.delta.content;
            if (options.onChunk) {
              options.onChunk(parsed.delta.content);
            }
          }

          // assistant 完整消息
          if (parsed.type === 'assistant' && parsed.message?.content) {
            fullContent = parsed.message.content;
          }

          // result 最终结果
          if (parsed.type === 'result') {
            fullContent = parsed.result || fullContent;
          }
        } catch {
          // 忽略解析失败的行
        }
      }
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve({ content: fullContent, usage: null });
      } else {
        reject(new Error(`CLI 流式退出码 ${code}: ${stderr.slice(0, 500)}`));
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(new Error(`启动 CLI 失败: ${err.message}`));
    });
  }).finally(release));
}

module.exports = { callTraeCli, callTraeCliStream, getOrCreateSession };