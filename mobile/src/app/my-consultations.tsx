import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link, Stack } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Body, Button, Card, Screen, SectionLabel, Title, Badge } from '@/components/ui';
import { getApiError, getMyConsultations } from '@/services/api';
import { Consultation } from '@/types/api';
import { spacing } from '@/theme/spacing';

function ConsultationCard({ item }: { item: Consultation }) {
  return (
    <Link href={{ pathname: '/consultation/[id]', params: { id: String(item.id) } }} asChild>
      <Button
        label={`${item.topic} · ${item.status}`}
        tone="outline"
        icon="chatbubble-ellipses-outline"
        accessibilityLabel={`Open consultation with ${item.expert_name}: ${item.topic}, ${item.status}`}
      />
    </Link>
  );
}

export default function MyConsultationsScreen() {
  const consultations = useQuery({
    queryKey: ['my-consultations'],
    queryFn: getMyConsultations,
    refetchInterval: 10000,
  });

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: 'My consultations' }} />
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.list}>
          <SectionLabel>Farmer account</SectionLabel>
          <Title>My consultations</Title>
          {consultations.isLoading ? <Body muted>Loading your consultations...</Body> : null}
          {consultations.isError ? <Body muted>{getApiError(consultations.error, 'Could not load consultations. Sign in as a farmer.')}</Body> : null}
          {consultations.data?.length === 0 ? (
            <Card>
              <Body muted>You have not requested a consultation yet.</Body>
              <Link href="/experts" asChild><Button label="Browse experts" /></Link>
            </Card>
          ) : null}
          {consultations.data?.map((item) => (
            <Card key={item.id}>
              <View style={styles.row}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Title small>{item.topic}</Title>
                  <Body muted>{`With ${item.expert_name}`}</Body>
                </View>
                <Badge label={item.status} tone={item.status === 'active' ? 'success' : 'neutral'} />
              </View>
              {item.status === 'completed' ? (
                <Body muted>
                  {`${item.minutes_billed || 0} min · ₹${Number(item.amount || 0).toFixed(2)} · ${item.payment?.paid ? 'Paid' : 'Unpaid'}`}
                </Body>
              ) : null}
              <ConsultationCard item={item} />
            </Card>
          ))}
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  list: { padding: spacing.lg, gap: spacing.md },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.sm },
});
