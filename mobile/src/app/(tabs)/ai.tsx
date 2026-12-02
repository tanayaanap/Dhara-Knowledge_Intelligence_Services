import { useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Button, Field, Screen, Body } from '@/components/ui';
import { sendChatMessage } from '@/services/api';
import { ChatMessage } from '@/types/api';
import { useLocale } from '@/i18n';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { useAppTheme } from '@/theme/use-app-theme';

export default function AiScreen() {
  const { colors } = useAppTheme();
  const { t } = useLocale();
  const [text, setText] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const chat = useMutation({ mutationFn: sendChatMessage });

  const send = async () => {
    const clean = text.trim();
    if (!clean) return;
    setText('');
    setMessages((prev) => [...prev, { id: `${Date.now()}-u`, role: 'user', text: clean }]);
    try {
      const reply = await chat.mutateAsync(clean);
      setMessages((prev) => [...prev, { id: `${Date.now()}-a`, role: 'assistant', text: reply }]);
    } catch {
      setMessages((prev) => [...prev, { id: `${Date.now()}-e`, role: 'assistant', text: t('ai.offline') }]);
    }
  };

  return (
    <Screen>
      <SafeAreaView style={styles.safe}>
        <KeyboardAvoidingView style={styles.wrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {messages.length === 0 ? (
            <View style={[styles.welcomePanel, { backgroundColor: colors.ink }]}>
              <View style={[styles.welcomeIcon, { backgroundColor: colors.sun }]}>
                <Ionicons name="leaf" size={23} color={colors.ink} />
              </View>
              <Text style={[styles.welcomeTitle, { color: colors.surface }]}>{t('ai.title')}</Text>
              <Text style={styles.welcomeSubtitle}>{t('ai.subtitle')}</Text>
            </View>
          ) : null}
          <FlatList
            data={messages}
            keyExtractor={(item) => item.id}
            ListEmptyComponent={(
              <View style={[styles.emptyPrompt, { backgroundColor: colors.surface }]}>
                <View style={[styles.promptMark, { backgroundColor: colors.primarySoft }]}>
                  <Ionicons name="chatbubble-ellipses-outline" size={23} color={colors.primary} />
                </View>
                <Text style={[styles.promptTitle, { color: colors.text }]}>{t('ai.emptyTitle')}</Text>
                <Body muted>{t('ai.emptyBody')}</Body>
              </View>
            )}
            renderItem={({ item }) => (
              <View style={[styles.bubble, item.role === 'user' ? styles.userBubble : styles.assistantBubble, { backgroundColor: item.role === 'user' ? colors.primary : colors.surface, borderColor: colors.line }]}>
                <Text style={{ color: item.role === 'user' ? '#FFFFFF' : colors.text, fontFamily: typography.bodyFamily, lineHeight: 23 }}>{item.text}</Text>
              </View>
            )}
            contentContainerStyle={styles.messages}
          />
          <View style={styles.composer}>
            <View style={styles.input}><Field label={t('ai.title')} value={text} onChangeText={setText} placeholder={t('ai.placeholder')} /></View>
            <Button label={t('ai.ask')} icon="send" onPress={send} loading={chat.isPending} fullWidth={false} />
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  wrap: { flex: 1, padding: spacing.lg, gap: spacing.md },
  welcomePanel: { minHeight: 190, borderRadius: 30, padding: spacing.xl, justifyContent: 'flex-end', gap: spacing.sm },
  welcomeIcon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  welcomeTitle: { fontFamily: typography.display, fontSize: 32, lineHeight: 38 },
  welcomeSubtitle: { color: 'rgba(255,248,232,0.78)', fontFamily: typography.bodyFamily, fontSize: 14, lineHeight: 21 },
  messages: { gap: spacing.md, paddingVertical: spacing.sm, flexGrow: 1 },
  emptyPrompt: { alignSelf: 'center', alignItems: 'center', gap: spacing.sm, maxWidth: 280, padding: spacing.xl, borderRadius: 28, marginTop: spacing.md },
  promptMark: { width: 48, height: 48, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  promptTitle: { fontFamily: typography.displayMedium, fontSize: 20, textAlign: 'center' },
  bubble: { maxWidth: '86%', borderRadius: 22, padding: spacing.md, borderWidth: StyleSheet.hairlineWidth },
  userBubble: { alignSelf: 'flex-end', borderBottomRightRadius: 7 },
  assistantBubble: { alignSelf: 'flex-start', borderBottomLeftRadius: 7 },
  composer: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end', paddingTop: spacing.sm },
  input: { flex: 1 },
});