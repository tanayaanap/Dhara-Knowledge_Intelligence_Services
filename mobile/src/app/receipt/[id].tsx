import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link, Stack, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Body, Button, Card, Screen, SectionLabel, Title } from '@/components/ui';
import { getApiError, getConsultationReceipt } from '@/services/api';
import { spacing } from '@/theme/spacing';
import { useLocale } from '@/i18n';

// Set to false once you switch to live Razorpay keys.
const SHOW_TEST_NOTE = true;

const METHOD_LABELS: Record<string, string> = {
  upi: 'UPI',
  card: 'Debit / credit card',
  netbanking: 'Net banking',
  wallet: 'Wallet',
  paylater: 'Pay Later',
  emi: 'EMI',
};

function ReceiptRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Body muted>{label}</Body>
      <Body>{value}</Body>
    </View>
  );
}

export default function ReceiptScreen() {
  const { id: routeId } = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(routeId) ? routeId[0] : routeId;
  const { locale } = useLocale();
  const receiptQuery = useQuery({
    queryKey: ['consultation-receipt', id],
    queryFn: () => getConsultationReceipt(id),
    retry: false,
  });
  const receipt = receiptQuery.data;
  const date = (value: string) => value ? new Date(value).toLocaleString(locale) : '—';
  const methodLabel = (m: string) => METHOD_LABELS[m] || m;

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: 'Fee receipt' }} />
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.list}>
          {receiptQuery.isLoading ? <Body muted>Loading fee receipt...</Body> : null}
          {receiptQuery.isError ? <Body>{getApiError(receiptQuery.error, 'Could not load receipt.')}</Body> : null}
          {receipt ? (
            <Card>
              <SectionLabel>DharaAI · Payment receipt · PAID</SectionLabel>
              <Title>Consultation fee receipt</Title>
              <ReceiptRow label="Receipt number" value={receipt.receipt_no} />
              <ReceiptRow label="Payment ID (Razorpay)" value={receipt.reference} />
              <ReceiptRow label="Paid on" value={date(receipt.paid_at)} />
              <ReceiptRow label="Payment method" value={methodLabel(receipt.method)} />
              <ReceiptRow label="Farmer" value={receipt.farmer_name} />
              <ReceiptRow
                label="Expert"
                value={`${receipt.expert_name}${receipt.expert_qualification ? ` (${receipt.expert_qualification})` : ''}`}
              />
              <ReceiptRow label="Topic" value={receipt.topic} />
              <ReceiptRow label="Session" value={`${date(receipt.started_at)} — ${date(receipt.ended_at)}`} />
              <ReceiptRow label="Duration × rate" value={`${receipt.minutes_billed} × ₹${receipt.rate_per_minute}`} />
              <View style={styles.total}>
                <Body>Total</Body>
                <Title>{`₹${Number(receipt.amount).toFixed(2)}`}</Title>
              </View>
              <Body muted>Payment processed securely by Razorpay. DharaAI does not see or store your card, UPI or bank details.</Body>
              {SHOW_TEST_NOTE ? (
                <Body muted>Razorpay test mode: this is a test transaction and no real money was charged.</Body>
              ) : null}
              <Link href={{ pathname: '/consultation/[id]', params: { id } }} asChild>
                <Button label="Back to chat" icon="chatbubble-outline" tone="outline" />
              </Link>
            </Card>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  list: { padding: spacing.lg, gap: spacing.md },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, paddingVertical: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#DDE4E0' },
  total: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.sm },
});