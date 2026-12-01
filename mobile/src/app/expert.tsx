import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link, Stack } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Body, Button, Card, Field, Screen, SectionLabel, Title, Badge } from '@/components/ui';
import {
  getApiError,
  getExpertConsultations,
  getExpertSession,
  loginExpert,
  logoutExpert,
} from '@/services/api';
import { Consultation } from '@/types/api';
import { spacing } from '@/theme/spacing';

function ExpertConsultation({ item }: { item: Consultation }) {
  return (
    <Link href={{ pathname: '/consultation/[id]', params: { id: String(item.id) } }} asChild>
      <Button
        label={`${item.topic} · ${item.status}`}
        tone="outline"
        icon="chatbubble-ellipses-outline"
        accessibilityLabel={`Open consultation from ${item.farmer_name}: ${item.topic}, ${item.status}`}
      />
    </Link>
  );
}

export default function ExpertScreen() {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const session = useQuery({ queryKey: ['expert-session'], queryFn: getExpertSession });
  const consultations = useQuery({
    queryKey: ['expert-consultations'],
    queryFn: getExpertConsultations,
    enabled: !!session.data?.authenticated,
    refetchInterval: 10000,
  });
  const signIn = useMutation({
    mutationFn: loginExpert,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['expert-session'] });
      await queryClient.invalidateQueries({ queryKey: ['expert-consultations'] });
    },
  });
  const signOut = useMutation({
    mutationFn: logoutExpert,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['expert-session'] });
      queryClient.removeQueries({ queryKey: ['expert-consultations'] });
    },
  });

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: 'Expert portal' }} />
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.list}>
          <SectionLabel>Expert portal</SectionLabel>
          <Title>Consultation requests</Title>

          {session.isLoading ? <Body muted>Checking expert account...</Body> : null}
          {!session.data?.authenticated ? (
            <Card>
              <Body muted>Sign in with your approved expert account to view and answer farmer requests.</Body>
              <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
              <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry />
              {signIn.isError ? <Body>{getApiError(signIn.error, 'Expert sign in failed.')}</Body> : null}
              <Button
                label="Expert sign in"
                icon="log-in-outline"
                loading={signIn.isPending}
                onPress={() => signIn.mutate({ email: email.trim(), password })}
              />
            </Card>
          ) : (
            <>
              <Card>
                <View style={styles.account}>
                  <View style={{ flex: 1 }}>
                    <Title small>{session.data.expert?.name || 'Expert'}</Title>
                    <Body muted>{session.data.expert?.email}</Body>
                  </View>
                  <Button label="Sign out" tone="outline" onPress={() => signOut.mutate()} />
                </View>
              </Card>
              {consultations.isLoading ? <Body muted>Loading consultation requests...</Body> : null}
              {consultations.isError ? <Body muted>{getApiError(consultations.error, 'Could not load requests.')}</Body> : null}
              {consultations.data?.length === 0 ? <Body muted>No consultation requests yet.</Body> : null}
              {consultations.data?.map((item) => (
                <Card key={item.id}>
                  <View style={styles.requestHeader}>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Title small>{item.topic}</Title>
                      <Body muted>{`From ${item.farmer_name}`}</Body>
                    </View>
                    <Badge label={item.status} tone={item.status === 'active' ? 'success' : 'neutral'} />
                  </View>
                  <Body>{item.message}</Body>
                  <ExpertConsultation item={item} />
                </Card>
              ))}
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  list: { padding: spacing.lg, gap: spacing.md },
  account: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  requestHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.sm },
});
