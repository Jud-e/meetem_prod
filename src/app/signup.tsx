import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { authErrorMessage, signUp } from '@/services/authService';
import { ActionButton, Field, FormPage, Heading, TextLink } from '@/components/MeetEmUI';

export default function SignUpScreen() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const busy = useRef(false);

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = 'Enter your name';
    if (!email.includes('@')) next.email = 'Enter a valid email';
    if (password.length < 8) next.password = 'Minimum 8 characters';
    if (confirm !== password) next.confirm = 'Passwords do not match';
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleContinue() {
    if (busy.current || !validate()) return;
    busy.current = true;
    setLoading(true);
    try {
      await signUp(email, password, name);
      router.push('/username');
    } catch (e) {
      setErrors({ email: authErrorMessage(e) });
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  return <FormPage onBack={() => router.back()} disabled={loading}>
    <Heading title="Find your people." subtitle="Create your MeetEm account to get started." />
    <Field label="Full name" placeholder="Your name" icon="person-outline" value={name}
      onChangeText={setName} error={errors.name} editable={!loading} autoCapitalize="words" />
    <Field label="Email address" placeholder="you@example.com" icon="mail-outline" value={email}
      onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoCorrect={false}
      error={errors.email} editable={!loading} />
    <Field label="Password" placeholder="At least 8 characters" icon="lock-closed-outline"
      value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} error={errors.password} editable={!loading} />
    <Field label="Confirm password" placeholder="Re-enter your password" icon="lock-closed-outline"
      value={confirm} onChangeText={setConfirm} secureTextEntry autoCapitalize="none" autoCorrect={false} error={errors.confirm} editable={!loading}
      onSubmitEditing={handleContinue} returnKeyType="go" />
    <View style={{ marginTop: 10, gap: 5 }}>
      <ActionButton label="Continue" icon="arrow-forward" onPress={handleContinue} loading={loading} />
      {!loading && <TextLink onPress={() => router.push('/login')}>Already have an account? Log in</TextLink>}
    </View>
  </FormPage>;
}
