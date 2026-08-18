FROM node:20-alpine

# 安装 traecli 依赖
RUN apk add --no-cache curl bash

# 安装 traecli（官方安装脚本）
RUN curl -fsSL https://trae.cn/trae-cli/install.sh | sh && \
    ~/.local/bin/traecli --version

# 将 traecli 加入 PATH
ENV PATH="/root/.local/bin:${PATH}"

WORKDIR /app

# 安装 Node 依赖
COPY package.json ./
RUN npm install --production

# 复制源码
COPY src/ ./src/

EXPOSE 3000

CMD ["node", "src/index.js"]