/** 订单状态响应 */
export interface Root {
  status: Status;
  statusCode: StatusCode;
  items: Item[];
}

export enum Status {
  Pending = "pending",
  Paid = "paid",
  Shipped = "shipped",
  Cancelled = "cancelled"
}

export enum StatusCode {
  待支付 = 0,
  已支付 = 1,
  已发货 = 2,
  已取消 = 3
}

export interface Item {
  currency: Currency;
  quantity: number;
}

export enum Currency {
  CNY = "CNY",
  USD = "USD"
}
