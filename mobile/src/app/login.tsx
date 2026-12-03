import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link } from 'expo-router';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { Body, Button, Card, Field, Screen } from '@/components/ui';
import { useAuth } from '@/context/auth-context';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { useAppTheme } from '@/theme/use-app-theme';

const schema = z.object({ email: z.email(), password: z.string().min(1) });
type Form = z.infer<typeof schema>;

export default function LoginScreen() {
  const { colors } = useAppTheme();
  const { signIn } = useAuth();
  const { control, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } });
  const submit = handleSubmit(async (values) => {
    try { await signIn(values); } catch (e) { setError('root', { message: e instanceof Error ? e.message : 'Login failed' }); }
  });
  return (
    <Screen><SafeAreaView style={styles.safe}><ScrollView contentContainerStyle={styles.stack}>
      <View style={[styles.hero, { backgroundColor: colors.primary }]}>
        <View style={styles.brand}>
          <View style={[styles.logo, { backgroundColor: colors.sun }]}><Text style={[styles.logoText, { color: colors.ink }]}>D</Text></View>
          <Text style={[styles.brandText, { color: colors.surface }]}>Dhara</Text>
        </View>
        <Text style={styles.heroTitle}>Welcome back</Text>
        <Text style={styles.heroBody}>Sign in to continue making confident farm decisions.</Text>
      </View>
      <Card><Controller control={control} name="email" render={({ field }) => <Field label="Email" autoCapitalize="none" keyboardType="email-address" value={field.value} onChangeText={field.onChange} error={errors.email?.message} />} />
      <Controller control={control} name="password" render={({ field }) => <Field label="Password" secureTextEntry value={field.value} onChangeText={field.onChange} error={errors.password?.message} />} />
      <Button label="Sign in" icon="log-in" loading={isSubmitting} onPress={submit} />{errors.root ? <Body muted>{errors.root.message}</Body> : null}</Card>
      <Link href="/register" asChild><Button label="Create a new account" tone="neutral" /></Link>
    </ScrollView></SafeAreaView></Screen>
  );
}
const styles = StyleSheet.create({
  safe: { flex: 1, padding: spacing.lg },
  stack: { gap: spacing.lg },
  hero: { borderRadius: 30, padding: spacing.xl, minHeight: 224, justifyContent: 'flex-end', gap: spacing.sm },
  brand: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  logo: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  logoText: { fontFamily: typography.display, fontSize: 25 },
  brandText: { fontFamily: typography.display, fontSize: 23 },
  heroTitle: { color: '#FBF5E9', fontFamily: typography.display, fontSize: 34, lineHeight: 40 },
  heroBody: { color: 'rgba(251,245,233,0.82)', fontFamily: typography.bodyFamily, fontSize: 14, lineHeight: 21 },
});
