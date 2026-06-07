export type PurchaseListItem = {
  sku: string;
  name: string;
  size: string;
  quantity: number;
  costPrice: number;
};

export type PurchaseListParseResult = {
  docType: "purchase_list";
  items: PurchaseListItem[];
};
