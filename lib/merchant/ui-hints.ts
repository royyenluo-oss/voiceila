/** 页面内控件点击/聚焦时的人性化用法介绍（可被 assistant_scripts.uiHints 覆盖） */

export const UI_HINTS: Record<string, string> = {
  // —— 销售开单 ——
  "dashboard.search":
    "这儿可以直接输商品名字、款号或条码，回车就能加进购物车；有扫码枪的话对着扫一下也行。",
  "dashboard.camera-scan": "打开摄像头就能扫条码，适合柜台没有扫码枪时用。",
  "dashboard.image-search": "拍张吊牌或商品图，我帮你识图找同款，不用手打名字。",
  "dashboard.hang-order": "忙不过来可以先挂单，等会儿从挂单列表里接着开。",
  "dashboard.member-tab": "卖会员价就切到会员，散客不用选。",
  "dashboard.member-search": "输手机号或会员编号，点加载就能带出积分和余额。",
  "dashboard.member-points": "这儿填要用多少积分抵钱，系统会自动算能抵多少。",
  "dashboard.member-balance": "会员储值余额也能抵扣，填在这儿就行。",
  "dashboard.coupon": "有优惠券码的话输进去，点核销看看能不能用。",
  "dashboard.payment": "现金、微信、支付宝分开填，填够应收金额就可以收款了。",
  "dashboard.checkout": "核对右边金额没问题，点这儿就收款并自动扣库存啦。",
  "dashboard.refund": "要退货的话展开这儿，输原单号就能办退款。",

  // —— 会员管理 ——
  "members.add": "点这儿新建会员，姓名手机号填一下就好，编号系统自动给。",
  "members.tag-filter": "按标签筛会员，比如 VIP、老客户，选完列表就刷新了。",
  "members.row-edit": "改会员资料点编辑，姓名手机等级都能调。",
  "members.row-balance": "给会员充值或扣储值，点储值，填正数充、负数扣。",
  "members.row-points": "手动加积分或扣积分，点积分那栏就行。",
  "members.row-history": "想看这位会员消费记录，点流水就全列出来了。",

  // —— 库存管理 ——
  "inventory.search": "输名字或编号模糊搜，配合下面查询按钮刷新列表。",
  "inventory.tag-ocr": "拍吊牌识图找货，不用记款号，适合仓库对货。",
  "inventory.stocktake": "盘点在这开，扫条码加实盘数，和系统账对一下。",
  "inventory.slow-filter": "点滞销分析，看哪些货压仓超过九十天，好做促销。",
  "inventory.query": "筛完条件点查询，列表和分页会按你的条件更新。",

  // —— 商品入库 ——
  "inbound.photo": "拍吊牌、采购清单或选图片，AI 帮你把款号、颜色尺码填好，你再核对数量。",
  "inbound.excel": "货多的时候用 Excel 批量导，按模板填完一次上传。",
  "inbound.submit": "数量进价都对上了，点确认入库，库存马上增加。",

  // —— 历史开单 ——
  "orders.date-filter": "选起止日期，只查这段时间的单子。",
  "orders.member-filter": "输会员手机或名字，快速找到他的消费记录。",
  "orders.export": "把当前筛选结果导出 Excel，方便对账。",

  // —— 数据统计 ——
  "analytics.range": "切换近七天、三十天或九十天，看不同周期的走势。",
  "analytics.ai-advice": "这儿有 AI 根据你店的数据给经营建议，每天更新一次。",
};

export function getUiHintText(key: string): string | null {
  return UI_HINTS[key] ?? null;
}
