export type RazorpayCheckoutOptions = {
  amount: number;
  currency: string;
  description: string;
  key: string;
  name: string;
  order_id: string;
  prefill?: { name?: string; email?: string; contact?: string };
  theme?: { color: string };
};

export type RazorpayCheckoutResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};
