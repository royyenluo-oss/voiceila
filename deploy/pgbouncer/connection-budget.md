# PgBouncer 连接预算计算器（Phase 2 Task P2.8）
#
# 连接预算 = (应用实例数 × 每实例池大小) + (Worker 数 × 每Worker池大小) + 迁移/运维
#
# 示例（目标 1000 并发）：
#   - 应用实例：2 × max=8 = 16 连接
#   - Worker：2 × max=5 = 10 连接
#   - 迁移/运维：5 连接
#   - 总计：31 连接（PostgreSQL max_connections=100 足够）
#
# PgBouncer default_pool_size = 20 足以覆盖 2 个应用实例
# reserve_pool_size = 5 用于突发流量
#
# PostgreSQL max_connections 建议：100（默认值足够）
# PgBouncer max_client_conn = 200（客户端连接数远大于数据库连接数）
