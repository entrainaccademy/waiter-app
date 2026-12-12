import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useAuth } from '../context/AuthContext.js';
import { Button, Notice } from '../components/ui.js';
import { colors, font, radius, space, TOUCH } from '../theme/index.js';
import { IS_CONFIGURED } from '../config/env.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginScreen() {
  const { login, notice } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [touched, setTouched] = useState(false);
  const busyRef = useRef(false);
  const pwRef = useRef(null);

  const emailErr = touched && !EMAIL_RE.test(email.trim()) ? 'Enter a valid email address.' : '';
  const pwErr = touched && !password ? 'Enter your password.' : '';

  const submit = async () => {
    setTouched(true);
    if (busyRef.current) return; // prevents double taps / hammering a backend with no rate limit
    if (!EMAIL_RE.test(email.trim()) || !password) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    const r = await login(email, password);
    busyRef.current = false;
    // On success the navigator swaps screens; only reset state when we are still mounted on failure.
    if (!r.ok) {
      setBusy(false);
      setError(r.message);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        <Text style={styles.brand}>NexPOS</Text>
        <Text style={[font.small, { marginBottom: space.xl }]}>Waiter sign in</Text>

        {!IS_CONFIGURED ? <Notice tone="danger">This build has no server address configured (EXPO_PUBLIC_API_BASE_URL).</Notice> : null}
        {notice ? <Notice tone="warn">{notice}</Notice> : null}
        {error ? <Notice tone="danger">{error}</Notice> : null}

        <Text style={styles.label}>Email</Text>
        <TextInput
          style={[styles.input, emailErr && styles.inputErr]}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="username"
          autoComplete="email"
          returnKeyType="next"
          onSubmitEditing={() => pwRef.current?.focus()}
          editable={!busy}
          placeholder="you@restaurant.com"
          placeholderTextColor={colors.textMuted}
        />
        {emailErr ? <Text style={styles.err}>{emailErr}</Text> : null}

        <Text style={styles.label}>Password</Text>
        <View style={[styles.input, styles.pwRow, pwErr && styles.inputErr]}>
          <TextInput
            ref={pwRef}
            style={{ flex: 1, fontSize: 16, color: colors.text }}
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!show}
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="password"
            autoComplete="password"
            returnKeyType="go"
            onSubmitEditing={submit}
            editable={!busy}
            placeholder="Password"
            placeholderTextColor={colors.textMuted}
          />
          <Pressable onPress={() => setShow((s) => !s)} hitSlop={12} accessibilityRole="button" accessibilityLabel={show ? 'Hide password' : 'Show password'}>
            <Text style={{ color: colors.primary, fontWeight: '600' }}>{show ? 'Hide' : 'Show'}</Text>
          </Pressable>
        </View>
        {pwErr ? <Text style={styles.err}>{pwErr}</Text> : null}

        <Button title="Sign in" onPress={submit} loading={busy} disabled={!IS_CONFIGURED} style={{ marginTop: space.xl }} />
        <Text style={[font.small, { marginTop: space.xl, textAlign: 'center' }]}>
          Use the account your manager created for you in NexPOS.
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: 'center', padding: space.xl, maxWidth: 480, width: '100%', alignSelf: 'center' },
  brand: { fontSize: 34, fontWeight: '800', color: colors.primary },
  label: { ...font.label, marginTop: space.lg, marginBottom: space.xs },
  input: { minHeight: TOUCH, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: space.md, fontSize: 16, color: colors.text },
  inputErr: { borderColor: colors.danger },
  pwRow: { flexDirection: 'row', alignItems: 'center' },
  err: { color: colors.danger, fontSize: 13, marginTop: space.xs },
});
