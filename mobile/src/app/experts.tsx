import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link, router, Stack } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Body, Button, Card, Field, Screen, SectionLabel, Title, Badge } from '@/components/ui';
import { getApiError, getExperts, requestConsultation } from '@/services/api';
import { useAuth } from '@/context/auth-context';
import { Expert } from '@/types/api';
import { spacing } from '@/theme/spacing';
import { useAppTheme } from '@/theme/use-app-theme';

export default function ExpertsScreen() {
  const { colors } = useAppTheme();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const experts = useQuery({ queryKey: ['experts'], queryFn: getExperts });
  const [selected, setSelected] = useState<Expert | null>(null);
  const [topic, setTopic] = useState('');
  const [message, setMessage] = useState('');
  const request = useMutation({
    mutationFn: requestConsultation,
    onSuccess: async (consultation) => {
      await queryClient.invalidateQueries({ queryKey: ['my-consultations'] });
      setSelected(null);
      setTopic('');
      setMessage('');
      router.push({ pathname: '/consultation/[id]', params: { id: String(consultation.id) } });
    },
  });

  const closeRequest = () => {
    setSelected(null);
    request.reset();
  };

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: 'Agricultural experts' }} />
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.list}>
          <SectionLabel>Consultation</SectionLabel>
          <Title>Talk to an expert</Title>
          <Body muted>Request a private chat. The timer and fee start only when you start an accepted consultation.</Body>

          <View style={styles.links}>
            <Link href="/my-consultations" asChild>
              <Button label="My consultations" icon="chatbubbles-outline" tone="outline" />
            </Link>
            <Link href="/expert" asChild>
              <Button label="Expert sign in" icon="person-outline" tone="outline" />
            </Link>
          </View>

          {experts.isLoading ? <Body muted>Loading experts...</Body> : null}
          {experts.isError ? <Body muted>{getApiError(experts.error, 'Could not load experts.')}</Body> : null}
          {experts.data?.length === 0 ? <Body muted>No approved experts are available right now.</Body> : null}

          {experts.data?.map((expert) => (
            <Card key={expert.id}>
              <View style={styles.expertHeader}>
                <View style={{ flex: 1 }}>
                  <Title small>{expert.name}</Title>
                  <Body muted>{expert.qualification}</Body>
                </View>
                <Badge
                  label={expert.available ? 'Available' : 'Unavailable'}
                  tone={expert.available ? 'success' : 'neutral'}
                />
              </View>
              <Body>{expert.bio}</Body>
              <Body muted>{expert.expertise.join(' · ')}</Body>
              <Body muted>
                {expert.experience_years} years · {expert.languages.join(', ')}
                {expert.location ? ` · ${expert.location}` : ''}
              </Body>
              <Body>{`₹${expert.rate_per_minute}/minute`}</Body>
              <Button
                label="Request consultation"
                icon="chatbubble-ellipses-outline"
                disabled={!expert.available}
                onPress={() => {
                  setSelected(expert);
                  request.reset();
                }}
              />
            </Card>
          ))}
        </ScrollView>
      </SafeAreaView>

      <Modal visible={!!selected} transparent animationType="slide" onRequestClose={closeRequest}>
        <View style={styles.overlay}>
          <View style={[styles.modal, { backgroundColor: colors.background }]}>
            <ScrollView contentContainerStyle={styles.modalContent}>
              <Title small>Request {selected?.name}</Title>
              <Body muted>{user ? `Signed in as ${user.name || user.email}` : 'Sign in as a farmer to send a request.'}</Body>
              <Field label="Topic" value={topic} onChangeText={setTopic} maxLength={120} />
              <Field
                label="Describe your question"
                value={message}
                onChangeText={setMessage}
                maxLength={1000}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
              />
              {selected ? <Body muted>{`Rate: ₹${selected.rate_per_minute} per minute. No fee is charged until you start the chat.`}</Body> : null}
              {request.isError ? <Body>{getApiError(request.error, 'Could not send request.')}</Body> : null}
              <Button
                label="Send request"
                loading={request.isPending}
                disabled={topic.trim().length < 3 || message.trim().length < 5}
                onPress={() => {
                  if (selected) request.mutate({ expert_id: selected.id, topic: topic.trim(), message: message.trim() });
                }}
              />
              <Button label="Cancel" tone="outline" onPress={closeRequest} />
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
  links: { gap: spacing.sm },
  expertHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.sm },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#00000066' },
  modal: { maxHeight: '85%', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing.lg },
  modalContent: { gap: spacing.md, paddingBottom: spacing.xl },
});
