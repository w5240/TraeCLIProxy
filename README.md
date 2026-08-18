# Trae CLI Proxy

Wrap the Trae Enterprise CLI as an OpenAI-compatible HTTP API for pure text model responses, consuming your Trae membership quota.

> [中文文档](README_zh.md)

## Features

- **OpenAI-Compatible API**: `POST /v1/chat/completions` + `GET /v1/models`, pluggable into ChatBox, Lobe Chat, Hermes, and other clients
- **Text-Only Output**: `--print` + `--disallowed-tool` dual protection, all tool calls disabled, only model text responses
- **Streaming**: SSE real-time streaming support
- **18 Models**: Full lineup of Doubao, GLM, MiniMax, Qwen, Kimi, and DeepSeek
- **API Key Auth**: Optional, all requests require `Authorization: Bearer` when enabled
- **Token Auth**: `TRAECLI_PERSONAL_ACCESS_TOKEN` env var for Docker/CI automation

## Project Structure

```
trae-cli-proxy/
├── src/
│   ├── index.js          # Entry point
│   ├── server.js         # Express server
│   ├── cli-handler.js    # CLI wrapper (streaming, sessions)
│   ├── openai-adapter.js # OpenAI format adapter
│   └── config.js         # Configuration (models, tool disabling)
├── Dockerfile
├── docker-compose.yml
├── .dockerignore
├── .env.example
└── package.json
```

## Available Models

> Updated: 2026-08-18. To update models, edit `src/config.js`.

| Model | Context Window |
|-------|---------------|
| Doubao-Seed-Evolving | 1M |
| GLM-5.2 | 1M |
| MiniMax-M3 | 1M |
| Qwen3.8-Max | 1M |
| DeepSeek-V4-Pro | 1M |
| DeepSeek-V4-Flash | 1M |
| DeepSeek-V4-Flash Official | 1M |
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

## Local Development

### Prerequisites

- Node.js 18+
- [Trae CLI](https://docs.trae.cn/cli_get-started-with-trae-cli) installed and logged in

### Quick Start

```bash
cd trae-cli-proxy
cp .env.example .env   # Edit .env and fill in your token
npm install
npm run dev
```

### Testing

```bash
# Non-streaming
curl http://localhost:3000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","content":"hello"}],"stream":false}'

# Streaming
curl -N http://localhost:3000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","content":"hello"}],"stream":true}'

# Switch model
curl http://localhost:3000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"DeepSeek-V4-Pro","messages":[{"role":"user","content":"hello"}],"stream":false}'
```

## Docker Deployment

### 1. Get Your Token

Go to [TRAE Enterprise Console](https://console.enterprise.trae.cn/) → Profile → Access Tokens → Generate CLI login token.

Token format: `trae-lt-xxx...` — **shown only once, copy and save it immediately**.

### 2. Configure

```bash
cp .env.example .env
```

Edit `.env` with your token and API key:

```env
TRAECLI_PERSONAL_ACCESS_TOKEN=trae-lt-xxxxxxxxxxxx
API_KEY=sk-your-secret-key
```

### 3. Start

```bash
docker compose up -d
```

### 4. Deploy to Remote Server

**Build image locally (Mac users must specify platform):**

```bash
docker build --platform linux/amd64 -t trae-cli-proxy .
docker save -o trae-cli-proxy.tar trae-cli-proxy
```

**Upload these 3 files to the server:**

```
trae-cli-proxy.tar
docker-compose.yml
.env
```

**Start on the server:**

```bash
docker load -i trae-cli-proxy.tar
docker compose up -d
```

## Client Setup

Set the API base URL to `http://your-server:3000`.

- **Without API_KEY**: Fill in any value for the API Key field
- **With API_KEY**: Use the key configured in `.env`

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Server port | 3000 |
| `DEFAULT_MODEL` | Default model | GLM-5.2 |
| `TIMEOUT` | CLI call timeout (ms) | 120000 |
| `MAX_CONCURRENCY` | Max concurrent CLI calls (tested 5/10/20/30 concurrent, no blocking, each responds 2.5s~4.2s) | 12 |
| `TRAECLI_PERSONAL_ACCESS_TOKEN` | CLI login token (required for Docker) | - |
| `TRAECLI_HOST` | Enterprise custom domain (optional) | - |
| `API_KEY` | API authentication key (optional, no auth if unset) | - |