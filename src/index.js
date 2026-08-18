const app = require('./server');
const config = require('./config');

app.listen(config.port, () => {
  console.log(`Trae CLI Proxy 启动`);
  console.log(`端口: ${config.port}`);
  console.log(`默认模型: ${config.defaultModel}`);
  console.log(`可用模型: ${config.availableModels.length} 个`);
  console.log(`API: http://localhost:${config.port}/v1/chat/completions`);
  console.log(`模型列表: http://localhost:${config.port}/v1/models`);
  console.log(`流式输出: 支持 (stream: true)`);
  console.log(`工具调用: 已禁用 (${config.disallowedTools.length} 个工具)`);
  console.log(`并发限制: ${config.maxConcurrency} (MAX_CONCURRENCY)`);
  console.log('');

  if (config.traeToken) {
    console.log(`认证方式: TRAECLI_PERSONAL_ACCESS_TOKEN (已配置)`);
    if (config.traeHost) {
      console.log(`专属域名: ${config.traeHost}`);
    }
  } else {
    console.log('认证方式: 交互式登录 (需先执行 traecli login)');
    console.log('Docker 部署请设置 TRAECLI_PERSONAL_ACCESS_TOKEN 环境变量');
    console.log('获取令牌: https://console.enterprise.trae.cn/ 个人信息 > 访问令牌');
  }
});