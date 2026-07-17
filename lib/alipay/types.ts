export type AlipayConfig = {
  appId: string;
  privateKey: string;
  alipayPublicKey: string;
  aesKey: string;
  sellerId: string;
  notifyUrl: string;
  returnUrl: string;
  gatewayUrl: string;
  sandbox: boolean;
};

export type AlipayGatewayJson = Record<string, unknown>;
