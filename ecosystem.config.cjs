/** PM2 生产进程配置：在项目根目录执行 pm2 start ecosystem.config.cjs
 * Phase 5 Task P5.4: 至少2个应用实例 + 2个 Worker，优雅下线，滚动重载
 */
const port = process.env.PORT || "3000";
const host = process.env.VOICEILA_BIND_HOST || "127.0.0.1";

module.exports = {
  apps: [
    {
      name: "voiceila",
      cwd: __dirname,
      script: "node_modules/next/dist/bin/next",
      args: `start -p ${port} -H ${host}`,
      instances: 2,
      exec_mode: "cluster",
      autorestart: true,
      max_memory_restart: "1800M",
      kill_timeout: 10_000, // 优雅下线等待
      wait_ready: false,
      env: {
        NODE_ENV: "production",
      },
    },
    {
      name: "voiceila-worker",
      cwd: __dirname,
      script: "node_modules/.bin/tsx",
      args: "lib/platform/jobs/worker.ts",
      instances: 2,
      exec_mode: "fork",
      autorestart: true,
      max_memory_restart: "800M",
      kill_timeout: 15_000, // Worker 需要更多时间完成正在执行的任务
      env: {
        NODE_ENV: "production",
      },
    },
  ],
};
