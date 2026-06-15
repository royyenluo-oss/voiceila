export type WechatPayRuntime = {
  mchId: string;
  appId: string;
  apiV3Key: string;
  certSerialNo: string;
  keyPath: string;
  certPath: string;
  notifyUrl: string;
};

export type WechatMicropayResult = {
  ok: boolean;
  tradeState: string;
  tradeStateDesc?: string;
  transactionId?: string;
  outTradeNo: string;
  raw: Record<string, unknown>;
  errorCode?: string;
  errorMessage?: string;
  needQuery?: boolean;
};

export type WechatQueryResult = {
  ok: boolean;
  tradeState: string;
  tradeStateDesc?: string;
  transactionId?: string;
  outTradeNo: string;
  raw: Record<string, unknown>;
  errorCode?: string;
  errorMessage?: string;
};
