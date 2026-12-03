import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, money } from '../lib/expertApi';

// Loads Razorpay's checkout script once.
function loadRazorpay() {
    return new Promise((resolve, reject) => {
        if (window.Razorpay) return resolve();
        const s = document.createElement('script');
        s.src = 'https://checkout.razorpay.com/v1/checkout.js';
        s.onload = () => resolve();
        s.onerror = () => reject(new Error('Could not load Razorpay. Check your internet connection.'));
        document.body.appendChild(s);
    });
}

// Real checkout via Razorpay. Flow:
//   1. POST /pay/order  -> server creates a Razorpay order for the billed amount
//   2. Razorpay window  -> farmer picks UPI / card / netbanking and pays (we never see these details)
//   3. POST /pay/verify -> server verifies Razorpay's signature, then creates the Payment + receipt
function PaymentModal({ consultation, onPaid, onClose }) {
    const { t } = useTranslation();
    const [step, setStep] = useState('choose');     // choose | processing | success
    const [error, setError] = useState(null);
    const [payment, setPayment] = useState(null);

    const verify = async (resp) => {
        setStep('processing');
        try {
            const d = await api(`/api/consultations/${consultation.id}/pay/verify`, {
                method: 'POST',
                body: {
                    razorpay_order_id: resp.razorpay_order_id,
                    razorpay_payment_id: resp.razorpay_payment_id,
                    razorpay_signature: resp.razorpay_signature,
                },
            });
            setPayment(d.payment);
            setStep('success');
            onPaid(d.consultation);
        } catch (err) {
            setError(err.message || t('experts.pay.failed'));
            setStep('choose');
        }
    };

    const pay = async () => {
        setStep('processing'); setError(null);
        try {
            await loadRazorpay();
            const o = await api(`/api/consultations/${consultation.id}/pay/order`, { method: 'POST', body: {} });
            const rzp = new window.Razorpay({
                key: o.key_id,
                amount: o.amount,
                currency: o.currency,
                name: o.name,
                description: o.description,
                order_id: o.order_id,
                prefill: o.prefill,
                theme: { color: '#16a34a' },
                handler: verify,
                modal: { ondismiss: () => setStep('choose') },
            });
            rzp.on('payment.failed', (r) => {
                setError((r && r.error && r.error.description) || t('experts.pay.failed'));
                setStep('choose');
            });
            rzp.open();
        } catch (err) {
            setError(err.message || t('experts.pay.failed'));
            setStep('choose');
        }
    };

    return (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4" role="dialog" aria-modal="true" data-testid="payment-modal">
            <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
                <div className="bg-gradient-to-r from-green-600 to-emerald-600 text-white px-6 py-4 flex items-center justify-between">
                    <h2 className="font-bold">{t('experts.pay.modalTitle')}</h2>
                    <span className="text-[11px] font-bold tracking-wider bg-white/20 px-2 py-1 rounded">{t('experts.pay.securedBy', { defaultValue: 'Secured by Razorpay' })}</span>
                </div>

                <div className="p-6">
                    {step === 'success' ? (
                        <div className="text-center">
                            <div className="text-6xl mb-3">✅</div>
                            <h3 className="text-xl font-bold text-gray-800 dark:text-white mb-1">{t('experts.pay.success')}</h3>
                            <p className="text-2xl font-bold text-green-600 mb-2">{money(payment.amount)}</p>
                            <p className="text-sm text-gray-500 dark:text-gray-400 mb-5">{t('experts.pay.receiptNo')}: {payment.receipt_no}</p>
                            <div className="flex justify-center gap-3">
                                <Link to={`/receipt/${consultation.id}`} className="bg-green-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-green-700">{t('experts.pay.viewReceipt')}</Link>
                                <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-gray-200">{t('experts.pay.close')}</button>
                            </div>
                        </div>
                    ) : step === 'processing' ? (
                        <div className="text-center py-8">
                            <div className="mx-auto mb-4 h-12 w-12 rounded-full border-4 border-green-200 border-t-green-600 animate-spin" />
                            <p className="text-gray-700 dark:text-gray-200">{t('experts.pay.processing')}</p>
                        </div>
                    ) : (
                        <>
                            <div className="mb-5 rounded-xl bg-green-50 dark:bg-slate-700 p-4">
                                <p className="text-sm text-gray-500 dark:text-gray-300">{consultation.expert_name} · {consultation.topic}</p>
                                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{consultation.minutes_billed} min × {money(consultation.rate_per_minute)}</p>
                                <p className="mt-2 text-sm text-gray-500 dark:text-gray-300">{t('experts.pay.amountLabel')}</p>
                                <p className="text-3xl font-bold text-green-600">{money(consultation.amount)}</p>
                            </div>

                            <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
                                {t('experts.pay.razorpayNote', { defaultValue: 'You will choose UPI, card or netbanking in Razorpay’s secure window. We never see or store your payment details.' })}
                            </p>
                            {error && <p className="text-sm text-red-600 mb-3">{error}</p>}

                            <div className="flex justify-end gap-2">
                                <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-gray-200">{t('experts.cancel')}</button>
                                <button type="button" onClick={pay} className="bg-green-600 text-white px-5 py-2 rounded-lg font-semibold hover:bg-green-700">
                                    {t('experts.pay.confirm')} · {money(consultation.amount)}
                                </button>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}

export default PaymentModal;