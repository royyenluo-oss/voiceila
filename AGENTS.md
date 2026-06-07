<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

<!-- BEGIN:function-map-rules -->
# 功能地图版本维护

功能、路由、API、权限、部署或安全相关改动完成后，必须同步更新 `map/system-function-map.xml`（版本 +1、changeLogs、functionTree、functionExplain），并执行 `npm run map:snapshot` 生成快照。

详细规则见 `.cursor/rules/system-function-map.mdc`。
<!-- END:function-map-rules -->
