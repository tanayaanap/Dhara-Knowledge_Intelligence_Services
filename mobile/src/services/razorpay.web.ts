import type { RazorpayCheckoutOptions, RazorpayCheckoutResponse } from '@/types/razorpay';

type RazorpayInstance = {
  open(): void;
  on(event: 'payment.failed', callback: (response: { error?: { description?: string } }) => void): void;
};

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions & {
      handler: (response: RazorpayCheckoutResponse) => void;
      modal: { ondismiss: () => void };
    }) => RazorpayInstance;
  }
}

let scriptPromise: Promise<void> | null = null;

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve();
      script.onerror = () => {
        scriptPromise = null;
        reject(new Error('Could not load Razorpay. Check your internet connection.'));
      };
      document.body.appendChild(script);
    });
  }
  return scriptPromise;
}

export async function openRazorpayCheckout(options: RazorpayCheckoutOptions) {
  await loadRazorpay();

  return new Promise<RazorpayCheckoutResponse>((resolve, reject) => {
    let settled = false;
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      callback();
    };

    const checkout = new window.Razorpay!({
      ...options,
      handler: (response) => finish(() => resolve(response)),
      modal: { ondismiss: () => finish(() => reject(new Error('Payment cancelled.'))) },
    });
    checkout.on('payment.failed', (response) => {
      finish(() => reject(new Error(response.error?.description || 'Payment failed. Please try again.')));
    });
    checkout.open();
  });
}
