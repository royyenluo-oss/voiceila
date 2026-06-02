/** PM2 生产进程配置：在项目根目录执行 pm2 start ecosystem.config.cjs */
const port = process.env.PORT || "3000";
/** 单机 Nginx 反代默认 127.0.0.1；跨机网关时设 VOICEILA_BIND_HOST=0.0.0.0 */
const host = process.env.VOICEILA_BIND_HOST || "127.0.0.1";

module.exports = {
  apps: [
    {
      name: "voiceila",
      cwd: __dirname,
      script: "node_modules/next/dist/bin/next",
      args: `start -p ${port} -H ${host}`,
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_memory_restart: "1800M",
      env: {
        NODE_ENV: "production",
      },
    },
  ],
};
