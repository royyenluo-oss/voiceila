import type { MerchantMenuKey } from "@/lib/auth/menu-permissions";

/** 直接点击菜单 — 口语化简要介绍 */
export const MENU_BRIEF_TEXT: Record<MerchantMenuKey, string> = {
  dashboard: "这儿是收银开单，搜商品、选会员、收钱就行。",
  stores: "管门店信息的，新增编辑都在这儿。",
  inbound: "新货入库，拍照识吊牌、采购清单或者导 Excel 都可以。",
  inventory: "查库存、改数量、盘点，都在这个页面。",
  members: "会员都在这儿管，新建、充值都能办。",
  orders: "查以前的销售单，退货作废也在这儿。",
  analytics: "看卖多少、库存怎么样，还有经营分析。",
  migrate: "从别的系统把商品会员数据搬过来。",
  settings: "门店参数和 AI 语音，在这配置。",
  roles: "给店员配能看哪些菜单、能做什么操作。",
};

/** 先悬停再点击菜单 — 口语化引导，鼓励点页面内功能 */
export const MENU_GUIDE_TEXT: Record<MerchantMenuKey, string> = {
  dashboard:
    "先把货加到右边购物车，上面能搜款号也能扫码。选好会员、填好收款方式点确认就好。你点哪个框或按钮，我再具体跟你说怎么用。",
  stores: "能新增门店、改名称地址。当前在哪家店营业，用页面顶部的切换器换。",
  inbound:
    "拍吊牌或采购清单 AI 帮你填字段，或者 Excel 一次导很多行。核对数量和进价后提交，库存就加上了。不懂的点一下按钮，我讲给你听。",
  inventory:
    "能搜款号查库存，吊牌识图也能找货。盘点、改安全库存都有。你想用哪个功能点一下，我告诉您怎么操作。",
  members:
    "这边能新建会员，也能充值、改积分。列表里每位会员后面都有操作按钮。你点具体功能，我再跟你说怎么用。",
  orders:
    "按日期筛单子，能作废、部分退货、补打小票。点明细看卖了哪些货。有哪个按钮不清楚，点一下我解释。",
  analytics:
    "切换天数看销售趋势，下面还有 AI 经营建议。哪个图表看不懂，点相关区域我帮你讲。",
  migrate: "按模板准备好 Excel，商品、会员、期初库存可以分批导。上传后系统会先校验再写入。",
  settings:
    "小票样式、积分规则在这配；AI 引擎里能换语音音色和助手话术。点进具体设置项，我可以介绍。",
  roles: "先建角色、勾选能看的菜单，再分给店员账号。点哪个步骤不确定，告诉我就行。",
};

export function getMenuBriefText(key: string, label: string): string {
  const text = MENU_BRIEF_TEXT[key as MerchantMenuKey];
  if (text) return text;
  return `这是${label}，进去看看就行。`;
}

export function getMenuGuideText(key: string, label: string): string {
  const text = MENU_GUIDE_TEXT[key as MerchantMenuKey];
  if (text) return text;
  return `这是${label}，点页面里的按钮，我再告诉您怎么用。`;
}
