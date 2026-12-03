import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link, Stack, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Body, Button, Card, Field, Screen, SectionLabel, Title, Badge } from '@/components/ui';
import {
  consultationAction,
  createConsultationPaymentOrder,
  getApiError,
  getConsultationPoll,
  sendConsultationMessage,
  verifyConsultationPayment,
} from '@/services/api';
import { openRazorpayCheckout } from '@/services/razorpay';
import { ConsultationMessage, ConsultationPayment } from '@/types/api';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { useAppTheme } from '@/theme/use-app-theme';

const LIVE_STATES = ['requested', 'accepted', 'active'];
function formatClock(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function getPaymentError(error: unknown) {
  if (error && typeof error === 'object' && 'description' in error && typeof error.description === 'string') {
    return error.description;
  }
  return getApiError(error, 'Payment could not be completed. Please try again.');
}

export default function ConsultationRoomScreen() {
  const { id: routeId } = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(routeId) ? routeId[0] : routeId;
  const queryClient = useQueryClient();
  const { colors } = useAppTheme();
  const chatState = useRef<{ id: string; lastId: number; messages: ConsultationMessage[] }>({
    id: '',
    lastId: 0,
    messages: [],
  });
  const [now, setNow] = useState(0);
  const [text, setText] = useState('');
  const [showPayment, setShowPayment] = useState(false);
  const [payment, setPayment] = useState<ConsultationPayment | null>(null);
  const poll = useQuery({
    queryKey: ['consultation', id],
    queryFn: async () => {
      if (chatState.current.id !== id) {
        chatState.current = { id, lastId: 0, messages: [] };
      }
      const current = chatState.current;
      const result = await getConsultationPoll(id, current.lastId);
      if (result.messages.length) {
        current.lastId = result.messages[result.messages.length - 1].id;
        current.messages = [...current.messages, ...result.messages];
      }
      return { ...result, messages: current.messages };
    },
    refetchInterval: (query) => (LIVE_STATES.includes(query.state.data?.consultation.status || '') ? 3000 : false),
    retry: false,
  });
  const consultation = poll.data?.consultation;
  const action = useMutation({
    mutationFn: (name: 'accept' | 'decline' | 'start' | 'end' | 'cancel') => consultationAction(id, name),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['consultation', id] }),
  });
  const send = useMutation({
    mutationFn: (message: string) => sendConsultationMessage(id, message),
    onSuccess: async () => {
      setText('');
      await queryClient.invalidateQueries({ queryKey: ['consultation', id] });
    },
  });
  const pay = useMutation({
    mutationFn: async () => {
      const order = await createConsultationPaymentOrder(id);
      const response = await openRazorpayCheckout({
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: order.name,
        description: order.description,
        order_id: order.order_id,
        prefill: order.prefill,
        theme: { color: '#16a34a' },
      });
      return verifyConsultationPayment(id, response);
    },
    onSuccess: async (result) => {
      setPayment(result.payment);
      await queryClient.setQueryData(['consultation', id], (old: typeof poll.data) => old
        ? { ...old, consultation: result.consultation }
        : old);
      await queryClient.invalidateQueries({ queryKey: ['consultation', id] });
      await queryClient.invalidateQueries({ queryKey: ['my-consultations'] });
    },
  });

  useEffect(() => {
    if (consultation?.status !== 'active') return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [consultation?.status]);

  if (!consultation) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: 'Consultation' }} />
        <SafeAreaView style={styles.safe}>
          <View style={styles.list}>
            {poll.isError ? <Body>{getApiError(poll.error, 'Could not load consultation.')}</Body> : <Body muted>Loading consultation...</Body>}
          </View>
        </SafeAreaView>
      </Screen>
    );
  }

  const isFarmer = consultation.role === 'farmer';
  const otherPerson = isFarmer ? consultation.expert_name : consultation.farmer_name;
  const elapsed = consultation.status === 'active'
    ? (consultation.elapsed_seconds || 0) + (now - poll.dataUpdatedAt) / 1000
    : 0;
  const cost = Math.max(1, Math.ceil(elapsed / 60)) * consultation.rate_per_minute;
  const messages = poll.data?.messages || [];
  const backHref = isFarmer ? '/my-consultations' : '/expert';

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: 'Consultation chat' }} />
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.list}>
          <Link href={backHref} asChild><Button label="Back to consultations" tone="outline" icon="arrow-back" /></Link>

          <Card>
            <View style={styles.row}>
              <View style={{ flex: 1, gap: 4 }}>
                <Title small>{consultation.topic}</Title>
                <Body muted>{otherPerson}</Body>
              </View>
              <Badge label={consultation.status} tone={consultation.status === 'active' ? 'success' : 'neutral'} />
            </View>

            {consultation.status === 'active' ? (
              <>
                <Body>{`Session time: ${formatClock(elapsed)}`}</Body>
                <Title small>{`Current fee: ₹${cost.toFixed(2)}`}</Title>
                <Body muted>{`Rate: ₹${consultation.rate_per_minute} per minute. Billed by the minute.`}</Body>
              </>
            ) : null}

            <View style={styles.actions}>
              {!isFarmer && consultation.status === 'requested' ? (
                <>
                  <Button label="Accept" onPress={() => action.mutate('accept')} loading={action.isPending} />
                  <Button label="Decline" tone="danger" onPress={() => action.mutate('decline')} disabled={action.isPending} />
                </>
              ) : null}
              {isFarmer && consultation.status === 'accepted' ? (
                <Button label="Start paid consultation" icon="play" onPress={() => action.mutate('start')} loading={action.isPending} />
              ) : null}
              {consultation.status === 'active' ? (
                <Button label="End consultation" icon="stop" tone="danger" onPress={() => action.mutate('end')} loading={action.isPending} />
              ) : null}
              {(consultation.status === 'requested' || consultation.status === 'accepted') && isFarmer ? (
                <Button label="Cancel request" tone="outline" onPress={() => action.mutate('cancel')} disabled={action.isPending} />
              ) : null}
            </View>
            {isFarmer && consultation.status === 'requested' ? <Body muted>Waiting for the expert to respond.</Body> : null}
            {isFarmer && consultation.status === 'accepted' ? (
              <Body muted>{`The fee of ₹${consultation.rate_per_minute}/minute starts when you start the chat.`}</Body>
            ) : null}
            {action.isError ? <Body>{getApiError(action.error, 'Could not update consultation.')}</Body> : null}
          </Card>

          {consultation.status === 'completed' ? (
            <Card accent="#059669">
              <SectionLabel>Session summary</SectionLabel>
              <Title small>{`${consultation.minutes_billed || 0} minute(s) · ₹${Number(consultation.amount || 0).toFixed(2)}`}</Title>
              <Body muted>{`Rate: ₹${consultation.rate_per_minute}/minute`}</Body>
              {consultation.payment?.paid ? (
                <>
                  <Badge label={`Paid · ${consultation.payment.receipt_no || ''}`} tone="success" />
                  <Link href={{ pathname: '/receipt/[id]', params: { id } }} asChild>
                    <Button label="View fee receipt" icon="receipt-outline" />
                  </Link>
                </>
              ) : isFarmer ? (
                <Button label="Pay now" icon="card-outline" onPress={() => setShowPayment(true)} />
              ) : (
                <Body muted>Waiting for the farmer to pay.</Body>
              )}
              <Body muted>Pay securely with Razorpay. Your receipt is issued after payment verification.</Body>
            </Card>
          ) : null}

          <Card>
            <SectionLabel>Private chat</SectionLabel>
            <View style={[styles.message, { backgroundColor: colors.elevated }]}>
              <Text style={[styles.sender, { color: colors.muted }]}>Original request</Text>
              <Text style={{ color: colors.text, fontFamily: typography.bodyFamily }}>{consultation.message}</Text>
            </View>
            {messages.map((message) => {
              const mine = message.sender === consultation.role;
              return (
                <View
                  key={message.id}
                  style={[
                    styles.message,
                    { alignSelf: mine ? 'flex-end' : 'flex-start', backgroundColor: mine ? colors.primary : colors.elevated },
                  ]}
                >
                  <Text style={{ color: mine ? '#FFFFFF' : colors.text, fontFamily: typography.bodyFamily, lineHeight: 23 }}>{message.text}</Text>
                </View>
              );
            })}
            {poll.isError ? <Body muted>{getApiError(poll.error, 'Chat updates are temporarily unavailable.')}</Body> : null}
            {consultation.status === 'active' ? (
              <>
                <Field label="Message" value={text} onChangeText={setText} maxLength={1000} multiline />
                {send.isError ? <Body>{getApiError(send.error, 'Could not send message.')}</Body> : null}
                <Button
                  label="Send message"
                  icon="send"
                  loading={send.isPending}
                  disabled={!text.trim()}
                  onPress={() => send.mutate(text.trim())}
                />
              </>
            ) : (
              <Body muted>Chat messages can be sent while the consultation is active.</Body>
            )}
          </Card>
        </ScrollView>
      </SafeAreaView>

      <Modal visible={showPayment} transparent animationType="slide" onRequestClose={() => setShowPayment(false)}>
        <View style={styles.overlay}>
          <View style={[styles.paymentModal, { backgroundColor: colors.background }]}>
            <View style={styles.paymentHeader}>
              <Text style={styles.paymentTitle}>Consultation payment</Text>
              <Text style={styles.secureLabel}>SECURED BY RAZORPAY</Text>
            </View>
            {pay.isPending ? (
              <View style={styles.paymentState}>
                <ActivityIndicator size="large" color="#16a34a" />
                <Body>Connecting to Razorpay and verifying your payment...</Body>
              </View>
            ) : payment ? (
              <View style={styles.paymentContent}>
                <Text style={styles.successIcon}>✓</Text>
                <Title small>Payment successful</Title>
                <Title>{`₹${Number(payment.amount).toFixed(2)}`}</Title>
                <Body muted>{`Receipt number: ${payment.receipt_no || ''}`}</Body>
                <Link href={{ pathname: '/receipt/[id]', params: { id } }} asChild>
                  <Button label="View fee receipt" icon="receipt-outline" />
                </Link>
                <Button label="Close" tone="outline" onPress={() => setShowPayment(false)} />
              </View>
            ) : (
              <ScrollView contentContainerStyle={styles.paymentContent}>
                <View style={styles.amountBox}>
                  <Body muted>{`${consultation.expert_name} · ${consultation.topic}`}</Body>
                  <Body muted>{`${consultation.minutes_billed || 0} min × ₹${consultation.rate_per_minute}/min`}</Body>
                  <Title>{`₹${Number(consultation.amount || 0).toFixed(2)}`}</Title>
                </View>
                <Body muted>You’ll choose UPI, card or netbanking in Razorpay’s secure checkout. Dhara never sees or stores your payment details.</Body>
                {pay.isError ? <Body>{getPaymentError(pay.error)}</Body> : null}
                <Button
                  label={`Pay ₹${Number(consultation.amount || 0).toFixed(2)} securely`}
                  onPress={() => pay.mutate()}
                />
                <Button label="Cancel" tone="outline" onPress={() => setShowPayment(false)} />
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  list: { padding: spacing.lg, gap: spacing.md },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.sm },
  actions: { gap: spacing.sm },
  message: { maxWidth: '90%', alignSelf: 'flex-start', padding: spacing.md, borderRadius: 16 },
  sender: { fontFamily: typography.bodyBold, fontSize: 11, marginBottom: 4 },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#00000066' },
  paymentModal: { maxHeight: '85%', borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' },
  paymentHeader: { backgroundColor: '#16a34a', padding: spacing.lg, gap: spacing.xs },
  paymentTitle: { color: '#FFFFFF', fontFamily: typography.bodyBold, fontSize: 18 },
  secureLabel: { alignSelf: 'flex-start', color: '#FFFFFF', fontFamily: typography.bodyBold, fontSize: 10, letterSpacing: 0.8, backgroundColor: '#FFFFFF33', paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: 5 },
  paymentContent: { gap: spacing.md, padding: spacing.lg, paddingBottom: spacing.xl },
  paymentState: { alignItems: 'center', gap: spacing.md, padding: spacing.xl },
  amountBox: { backgroundColor: '#16a34a12', borderRadius: 14, padding: spacing.md, gap: spacing.xs },
  successIcon: { alignSelf: 'center', color: '#16a34a', fontSize: 48, fontWeight: '700' },
});
