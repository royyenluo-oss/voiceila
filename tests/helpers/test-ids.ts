/** 与 scripts/seed-test-data.mjs 固定 UUID 保持一致 */
export const TEST_IDS = {
  userA: "11111111-1111-4111-8111-111111111111",
  userB: "22222222-2222-4222-8222-222222222222",
  merchantA: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  merchantB: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  storeA: "aaaaaaaa-0001-4001-8001-000000000001",
  storeB: "bbbbbbbb-0002-4002-8002-000000000002",
  productTypeA: "aaaaaaaa-0001-4001-8001-000000000011",
  invHighStock: "aaaaaaaa-0001-4001-8001-000000000021",
  invLowStock: "aaaaaaaa-0001-4001-8001-000000000022",
  invStoreB: "bbbbbbbb-0002-4002-8002-000000000021",
  memberA: "aaaaaaaa-0001-4001-8001-000000000031",
  batchHigh: "aaaaaaaa-0001-4001-8001-000000000041",
  batchLow: "aaaaaaaa-0001-4001-8001-000000000042",
} as const;
