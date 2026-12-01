import { useEffect } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Body, Button, Field, Screen, Title, SectionLabel, Section, Avatar, Divider } from '@/components/ui';
import { useAuth } from '@/context/auth-context';
import { getProfile, updateProfile } from '@/services/api';
import { spacing } from '@/theme/spacing';

type ProfileForm = { name: string; location: string; land_size: string };

export default function ProfileScreen() {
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
            <SectionLabel>Your account</SectionLabel>
            <Title>Your farm profile</Title>
            <Body muted>Sign in to save your farm details and get more useful guidance.</Body>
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
          <SectionLabel>Your account</SectionLabel>

          <View style={styles.identity}>
            <Avatar name={displayName} size={52} />
            <View style={{ flex: 1 }}>
              <Title small>{displayName}</Title>
              <Body muted>{profile.data?.email || user.email}</Body>
            </View>
          </View>

          <Divider />

          <Section label="Farm details">
            <View style={styles.stack}>
              {(['name', 'location', 'land_size'] as const).map((name) => (
                <Controller key={name} control={control} name={name} render={({ field }) => (
                  <Field label={name === 'land_size' ? 'Land size' : name[0].toUpperCase() + name.slice(1)} value={field.value} onChangeText={field.onChange} />
                )} />
              ))}
              <Button label="Save profile" icon="save" loading={save.isPending} onPress={handleSubmit((values) => save.mutate(values))} />
              {save.isSuccess ? <Body muted>Profile saved successfully.</Body> : null}
              {save.isError ? <Body muted>Could not save profile.</Body> : null}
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
  stack: { gap: spacing.md },
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
});