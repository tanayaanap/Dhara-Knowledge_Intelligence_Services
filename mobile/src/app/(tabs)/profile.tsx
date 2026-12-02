import { useEffect } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Body, Button, Field, Screen, Section, Avatar } from '@/components/ui';
import { useAuth } from '@/context/auth-context';
import { getProfile, updateProfile } from '@/services/api';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { useAppTheme } from '@/theme/use-app-theme';

type ProfileForm = { name: string; location: string; land_size: string };

export default function ProfileScreen() {
  const { colors } = useAppTheme();
  const { user, signOut, refreshUser } = useAuth();
  const queryClient = useQueryClient();
  const profile = useQuery({ queryKey: ['profile'], queryFn: getProfile, enabled: !!user });
  const { control, reset, handleSubmit } = useForm<ProfileForm>({ defaultValues: { name: '', location: '', land_size: '' } });
  const save = useMutation({
    mutationFn: updateProfile,
    onSuccess: async () => {
      await refreshUser();
      await profile.refetch();
      await queryClient.invalidateQueries({ queryKey: ['weather'] });
    },
  });

  useEffect(() => {
    if (profile.data) reset({ name: profile.data.name || '', location: profile.data.location || '', land_size: profile.data.land_size || '' });
  }, [profile.data, reset]);

  if (!user) {
    return (
      <Screen>
        <SafeAreaView style={styles.safe}>
          <View style={styles.stack}>
            <View style={[styles.guestPanel, { backgroundColor: colors.primary }]}>
              <Text style={styles.guestKicker}>YOUR PLACE IN THE FIELD</Text>
              <Text style={styles.guestTitle}>A little about your farm.</Text>
              <Text style={styles.guestBody}>Sign in to save your farm details and get more useful guidance.</Text>
            </View>
            <Link href="/login" asChild><Button label="Sign in" icon="log-in" /></Link>
            <Link href="/register" asChild><Button label="Create account" icon="person-add" tone="outline" /></Link>
          </View>
        </SafeAreaView>
      </Screen>
    );
  }

  const displayName = profile.data?.name || user.name || 'Farmer';

  return (
    <Screen>
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.stack}>
          <View style={[styles.identity, { backgroundColor: colors.primary }]}>
            <View style={styles.identityOrb} />
            <Avatar name={displayName} size={52} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.identityName}>{displayName}</Text>
              <Text style={styles.identityEmail}>{profile.data?.email || user.email}</Text>
            </View>
          </View>

          <Section label="Farm details" title="The essentials">
            <View style={[styles.formPanel, { backgroundColor: colors.surface }]}>
              <View style={styles.formStack}>
              {(['name', 'location', 'land_size'] as const).map((name) => (
                <Controller key={name} control={control} name={name} render={({ field }) => (
                  <Field label={name === 'land_size' ? 'Land size' : name[0].toUpperCase() + name.slice(1)} value={field.value} onChangeText={field.onChange} />
                )} />
              ))}
              <Button label="Save profile" icon="save" loading={save.isPending} onPress={handleSubmit((values) => save.mutate(values))} />
              {save.isSuccess ? <Body muted>Profile saved successfully.</Body> : null}
              {save.isError ? <Body muted>Could not save profile.</Body> : null}
              </View>
            </View>
          </Section>

          <Button label="Log out" icon="log-out-outline" tone="outline" onPress={signOut} />
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, padding: spacing.lg },
  stack: { gap: spacing.lg },
  guestPanel: { minHeight: 230, borderRadius: 32, padding: spacing.xl, justifyContent: 'flex-end', gap: spacing.md, overflow: 'hidden' },
  guestKicker: { color: '#FFF8E8', fontFamily: typography.bodyBold, fontSize: 11, letterSpacing: 1.1 },
  guestTitle: { color: '#FFF8E8', fontFamily: typography.display, fontSize: 35, lineHeight: 40 },
  guestBody: { color: 'rgba(255,248,232,0.82)', fontFamily: typography.bodyFamily, fontSize: 14, lineHeight: 21 },
  identity: { minHeight: 150, borderRadius: 30, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.xl, overflow: 'hidden' },
  identityOrb: { position: 'absolute', top: -62, right: -24, width: 184, height: 184, borderRadius: 92, backgroundColor: 'rgba(255,248,232,0.12)' },
  identityName: { color: '#FFF8E8', fontFamily: typography.display, fontSize: 26 },
  identityEmail: { color: 'rgba(255,248,232,0.76)', fontFamily: typography.bodyFamily, fontSize: 13 },
  formPanel: { borderRadius: 28, padding: spacing.lg },
  formStack: { gap: spacing.md },
});