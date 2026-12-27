import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { authErrorMessage, logIn } from '@/services/authService';
import { ActionButton, Field, FormPage, Heading, TextLink } from '@/components/MeetEmUI';

export default function LoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const busy = useRef(false);

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (!email.includes('@')) next.email = 'Enter a valid email';
    if (!password) next.password = 'Enter your password';
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleLogin() {
    if (busy.current || !validate()) return;
    busy.current = true;
    setLoading(true);
    try {
      await logIn(email, password);
      router.replace('/success');
    } catch (e) {
      setErrors({ password: authErrorMessage(e) });
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  return <FormPage onBack={() => router.back()} disabled={loading}>
    <Heading title="Welcome back." subtitle="Log in to keep exploring events and conversations." />
    <Field label="Email address" placeholder="you@example.com" icon="mail-outline"
      value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address"
      autoCorrect={false} error={errors.email} editable={!loading} />
    <Field label="Password" placeholder="Your password" icon="lock-closed-outline"
      value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} error={errors.password}
      editable={!loading} returnKeyType="go" onSubmitEditing={handleLogin} />
    <View style={{ gap: 8, marginTop: 14 }}>
      <ActionButton label="Log in" icon="arrow-forward" onPress={handleLogin} loading={loading} />
      {!loading && <TextLink onPress={() => router.push('/signup')}>New to MeetEm? Create an account</TextLink>}
    </View>
  </FormPage>;
}
