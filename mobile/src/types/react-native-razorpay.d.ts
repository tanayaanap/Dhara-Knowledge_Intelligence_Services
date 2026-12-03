declare module 'react-native-razorpay' {
  type RazorpayCheckoutOptions = {
    amount: number;
    currency: string;
    description: string;
    key: string;
    name: string;
    order_id: string;
    prefill?: { name?: string; email?: string; contact?: string };
    theme?: { color: string };
  };

  type RazorpayCheckoutResponse = {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  };

  const RazorpayCheckout: {
    open(options: RazorpayCheckoutOptions): Promise<RazorpayCheckoutResponse>;
  };

  export default RazorpayCheckout;
}
