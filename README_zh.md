# Trae CLI Proxy

将 Trae 企业版 CLI 封装为 OpenAI 兼容的 HTTP API，实现纯文本模型回答的代理调用，消耗 Trae 会员额度。

## 核心特性

- **OpenAI 兼容 API**：`POST /v1/chat/completions` + `GET /v1/models`，可直接接入 ChatBox、Lobe Chat、Hermes 等客户端
- **纯文本输出**：`--print` + `--disallowed-tool` 双重保险，禁用所有工具调用，只返回模型文字回答
- **流式输出**：支持 SSE 实时推送
- **18 个模型**：Doubao、GLM、MiniMax、Qwen、Kimi、DeepSeek 全系列
- **API Key 认证**：可选，设置后所有请求需携带 `Authorization: Bearer`
- **Token 认证**：通过 `TRAECLI_PERSONAL_ACCESS_TOKEN` 环境变量，适合 Docker/CI 自动化

## 项目结构

```
trae-cli-proxy/
├── src/
│   ├── index.js          # 入口
│   ├── server.js         # Express 服务器
│   ├── cli-handler.js    # CLI 调用封装（流式、会话）
│   ├── openai-adapter.js # OpenAI 格式转换
│   └── config.js         # 配置（模型列表、工具禁用）
├── Dockerfile
├── docker-compose.yml
├── .dockerignore
├── .env.example
└── package.json
```

## 可用模型

> 更新日期：2026-08-18。如需更新模型，编辑 `src/config.js`。

| 模型 | 上下文窗口 |
|------|-----------|
| Doubao-Seed-Evolving | 1M |
| GLM-5.2 | 1M |
| MiniMax-M3 | 1M |
| Qwen3.8-Max | 1M |
| DeepSeek-V4-Pro | 1M |
| DeepSeek-V4-Flash | 1M |
| DeepSeek-V4-Flash 正式版 | 1M |
| Doubao-Seed-2.1-Pro | 256K |
| Doubao-Seed-2.1-Turbo | 256K |
| Doubao-Seed-2.0-Code | 256K |
| Doubao-Seed-Code | 256K |
| Kimi-K2.7-Code | 256K |
| GLM-5.1 | 200K |
| MiniMax-M2.7 | 200K |
| GLM-5V-Turbo | 128K |
| GLM-5 | 128K |
| GLM-5-Turbo | 128K |
| Qwen3.7-Plus | 128K |

## 本地开发

### 环境要求

- Node.js 18+
- [Trae CLI](https://docs.trae.cn/cli_get-started-with-trae-cli) 已安装并登录

### 启动

```bash
cd trae-cli-proxy
cp .env.example .env   # 编辑 .env 填入 token
npm install
npm run dev
```

### 测试

```bash
# 非流式
curl http://localhost:3000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","content":"hello"}],"stream":false}'

# 流式
curl -N http://localhost:3000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","content":"hello"}],"stream":true}'

# 切换模型
curl http://localhost:3000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"DeepSeek-V4-Pro","messages":[{"role":"user","content":"hello"}],"stream":false}'
```

## Docker 部署

### 1. 获取 Token

前往 [TRAE 企业版控制台](https://console.enterprise.trae.cn/) → 个人信息 → 访问令牌 → 生成 CLI 登录令牌。

令牌格式：`trae-lt-xxx...`，**仅展示一次，务必复制保存**。

### 2. 配置

```bash
cp .env.example .env
```

编辑 `.env`，填入你的 token 和 API Key：

```env
TRAECLI_PERSONAL_ACCESS_TOKEN=trae-lt-xxxxxxxxxxxx
API_KEY=sk-your-secret-key
```

### 3. 启动

```bash
docker compose up -d
```

### 4. 部署到远程服务器

**本地构建镜像（Mac 需指定平台）：**

```bash
docker build --platform linux/amd64 -t trae-cli-proxy .
docker save -o trae-cli-proxy.tar trae-cli-proxy
```

**上传以下 3 个文件到服务器：**

```
trae-cli-proxy.tar
docker-compose.yml
.env
```

**服务器上启动：**

```bash
docker load -i trae-cli-proxy.tar
docker compose up -d
```

## 接入客户端

将客户端 API 地址设为 `http://your-server:3000`。

- **未设置 API_KEY**：API Key 随意填写
- **已设置 API_KEY**：填入 `.env` 中配置的 Key

## 环境变量

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `PORT` | 服务端口 | 3000 |
| `DEFAULT_MODEL` | 默认模型 | GLM-5.2 |
| `TIMEOUT` | CLI 调用超时（毫秒） | 120000 |
| `MAX_CONCURRENCY` | 最大并发 CLI 调用数（实测 5/10/20/30 并发均无阻塞，各进程独立响应 2.5s~4.2s） | 12 |
| `TRAECLI_PERSONAL_ACCESS_TOKEN` | CLI 登录令牌（Docker 必需） | - |
| `TRAECLI_HOST` | 企业专属域名（可选） | - |
| `API_KEY` | API 接口认证 Key（可选，不设置则不校验） | - |