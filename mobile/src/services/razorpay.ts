import RazorpayCheckout from 'react-native-razorpay';
import type { RazorpayCheckoutOptions } from '@/types/razorpay';

export function openRazorpayCheckout(options: RazorpayCheckoutOptions) {
  return RazorpayCheckout.open(options);
}
