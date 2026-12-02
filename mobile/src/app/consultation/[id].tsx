import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link, Stack, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Body, Button, Card, Field, Screen, SectionLabel, Title, Badge } from '@/components/ui';
import {
  consultationAction,
  getApiError,
  getConsultationPoll,
  payConsultation,
  sendConsultationMessage,
} from '@/services/api';
import { ConsultationMessage } from '@/types/api';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { useAppTheme } from '@/theme/use-app-theme';

const LIVE_STATES = ['requested', 'accepted', 'active'];
const paymentMethods = [
  ['upi', 'UPI'],
  ['card', 'Card'],
  ['netbanking', 'Net banking'],
] as const;

function formatClock(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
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
  const [method, setMethod] = useState<'upi' | 'card' | 'netbanking'>('upi');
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
    mutationFn: () => payConsultation(id, method),
    onSuccess: async (result) => {
      setShowPayment(false);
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
              <Body muted>Demo payment only: this records a receipt and does not move money.</Body>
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
            <ScrollView contentContainerStyle={styles.paymentContent}>
              <Title small>Consultation payment</Title>
              <Body>{`${consultation.topic} · ${consultation.minutes_billed || 0} min`}</Body>
              <Title>{`₹${Number(consultation.amount || 0).toFixed(2)}`}</Title>
              <Body muted>Demo checkout only. No payment details are collected and no money is transferred.</Body>
              {paymentMethods.map(([value, label]) => (
                <Pressable
                  key={value}
                  onPress={() => setMethod(value)}
                  style={[
                    styles.method,
                    { borderColor: method === value ? colors.primary : colors.line, backgroundColor: colors.surface },
                  ]}
                >
                  <Text style={{ color: colors.text, fontFamily: typography.bodyFamily }}>{`${method === value ? '●' : '○'}  ${label}`}</Text>
                </Pressable>
              ))}
              {pay.isError ? <Body>{getApiError(pay.error, 'Payment could not be recorded.')}</Body> : null}
              <Button label="Confirm demo payment" loading={pay.isPending} onPress={() => pay.mutate()} />
              <Button label="Cancel" tone="outline" onPress={() => setShowPayment(false)} />
            </ScrollView>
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
  paymentModal: { maxHeight: '85%', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing.lg },
  paymentContent: { gap: spacing.md, paddingBottom: spacing.xl },
  method: { padding: spacing.md, borderRadius: 12, borderWidth: 1 },
});
