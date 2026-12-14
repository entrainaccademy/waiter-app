import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFonts, Poppins_400Regular, Poppins_500Medium, Poppins_600SemiBold, Poppins_700Bold } from '@expo-google-fonts/poppins';
import Svg, { Path } from 'react-native-svg';
import { useAuth } from '../context/AuthContext.js';
import { Button, Notice } from '../components/ui.js';
import { colors, font, radius, space, TOUCH } from '../theme/index.js';
import { IS_CONFIGURED } from '../config/env.js';
import { api } from '../services/api.js';

const FONTS = {
  regular: { fontFamily: 'Poppins_400Regular' },
  medium: { fontFamily: 'Poppins_500Medium' },
  semi: { fontFamily: 'Poppins_600SemiBold' },
  bold: { fontFamily: 'Poppins_700Bold', fontWeight: 'normal' },
};

const Ic = ({ children, color = '#94A3B8' }) => (
  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">{children}</Svg>
);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginScreen() {
  const { login, notice } = useAuth();
  const [fontsLoaded] = useFonts({ Poppins_400Regular, Poppins_500Medium, Poppins_600SemiBold, Poppins_700Bold });
  const F = fontsLoaded ? FONTS : {}; // falls back to the system font while loading
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [touched, setTouched] = useState(false);
  const [mode, setMode] = useState('login'); // 'login' | 'forgot'
  const [info, setInfo] = useState('');
  const [cooldown, setCooldown] = useState(0);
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

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const openForgot = () => { setMode('forgot'); setError(''); setInfo(''); setTouched(false); };
  const backToLogin = () => { setMode('login'); setError(''); setInfo(''); setTouched(false); };

  const sendReset = async () => {
    setTouched(true);
    if (busyRef.current || cooldown > 0) return;
    if (!EMAIL_RE.test(email.trim())) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setInfo('');
    try {
      const res = await api.forgotPassword(email.trim().toLowerCase());
      setInfo(res?.message || 'If an active account exists with that email address, a password reset link has been sent.');
      setCooldown(30);
    } catch (e) {
      if (e?.kind === 'timeout') setError('The server took too long to respond. Please try again.');
      else if (e?.kind === 'network') setError('No internet connection. Check your network and try again.');
      else setError(e?.message || 'Could not send the reset link. Please try again.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const forgot = mode === 'forgot';

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#F8FAFC' }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={styles.dots}>
          {Array.from({ length: 40 }).map((_, i) => <View key={i} style={styles.dot} />)}
        </View>
        <View style={[styles.blob, { width: 460, height: 300, bottom: -170, alignSelf: 'center', backgroundColor: colors.primary, opacity: 0.16, borderRadius: 230 }]} />
        <View style={[styles.blob, { width: 360, height: 220, bottom: -140, alignSelf: 'center', backgroundColor: colors.primary, opacity: 0.22, borderRadius: 180 }]} />
      </View>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        <View style={styles.logoBox}>
          <Svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M7 3v7a2 2 0 0 0 2 2v9M11 3v7a2 2 0 0 1-2 2M9 3v6" />
            <Path d="M17 21V3c-2.2 1-3.5 3.5-3.5 7 0 1.7.6 2.5 1.5 3h2" />
          </Svg>
        </View>
        <Text style={[styles.brand, F.bold]}>NexPOS</Text>
        <Text style={[styles.sub, F.medium]}>Waiter</Text>
        <View style={styles.card}>
        <Text style={[styles.title, F.semi]}>{forgot ? 'Reset your password' : 'Login to Waiter App'}</Text>
        {forgot ? <Text style={[F.regular, styles.help]}>Enter your account email and we will send you a link to set a new password. The link works once and expires in 15 minutes.</Text> : null}

        {!IS_CONFIGURED ? <Notice tone="danger">This build has no server address configured (EXPO_PUBLIC_API_BASE_URL).</Notice> : null}
        {notice ? <Notice tone="warn">{notice}</Notice> : null}
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {info ? <Notice tone="success">{info}</Notice> : null}

                <View style={[styles.input, styles.pwRow, emailErr && styles.inputErr]}>
          <View style={styles.lead}><Ic><Path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><Path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" /></Ic></View>
          <TextInput
          style={[{ flex: 1, fontSize: 16, color: '#0F172A' }, F.regular]}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="username"
          autoComplete="email"
          returnKeyType={forgot ? 'send' : 'next'}
          onSubmitEditing={() => (forgot ? sendReset() : pwRef.current?.focus())}
          editable={!busy}
          placeholder="Email"
          placeholderTextColor="#94A3B8"
        />
        </View>
        {emailErr ? <Text style={styles.err}>{emailErr}</Text> : null}

        {!forgot ? (
          <>
            <Pressable onPress={openForgot} hitSlop={10} accessibilityRole="button" style={styles.forgotTop}>
              <Text style={[styles.forgotTopText, F.medium]}>Forgot password?</Text>
            </Pressable>
                <View style={[styles.input, styles.pwRow, { marginTop: 4 }, pwErr && styles.inputErr]}>
          <View style={styles.lead}><Ic><Path d="M5 11h14v10H5z" /><Path d="M8 11V7a4 4 0 0 1 8 0v4" /></Ic></View>
          <TextInput
            ref={pwRef}
            style={[{ flex: 1, fontSize: 16, color: '#0F172A' }, F.regular]}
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
            placeholderTextColor="#94A3B8"
          />
          <Pressable onPress={() => setShow((s) => !s)} hitSlop={12} accessibilityRole="button" accessibilityLabel={show ? 'Hide password' : 'Show password'}>
            <Ic color={show ? colors.primary : '#94A3B8'}>{show ? <><Path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><Path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" /></> : <><Path d="M17.9 17.9A10.9 10.9 0 0 1 12 20C5 20 1 12 1 12a18.5 18.5 0 0 1 5.1-5.9M9.9 4.2A9.1 9.1 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.2 3.2M1 1l22 22" /></>}</Ic>
          </Pressable>
        </View>
        {pwErr ? <Text style={styles.err}>{pwErr}</Text> : null}

          </>
        ) : null}
        {!forgot ? (
          <Button title="Login" onPress={submit} loading={busy} disabled={!IS_CONFIGURED} style={{ marginTop: space.lg }} />
        ) : (
          <>
            <Button
              title={cooldown > 0 ? `Resend in ${cooldown}s` : info ? 'Resend link' : 'Send reset link'}
              onPress={sendReset}
              loading={busy}
              disabled={!IS_CONFIGURED || cooldown > 0}
              style={{ marginTop: space.xl }}
            />
            <Pressable onPress={backToLogin} hitSlop={10} accessibilityRole="button" style={styles.forgotWrap}>
              <Text style={[styles.forgot, F.semi]}>Back to login</Text>
            </Pressable>
          </>
        )}
        {!forgot ? (
          <Text style={[F.regular, { marginTop: space.lg, textAlign: 'center', color: '#64748B', fontSize: 13 }]}>
            Use the account your manager created for you in NexPOS.
          </Text>
        ) : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: 'center', padding: space.xl, maxWidth: 480, width: '100%', alignSelf: 'center' },
  dots: { position: 'absolute', top: 24, left: 16, right: 16, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: '#CBD5E1', margin: 12, opacity: 0.7 },
  blob: { position: 'absolute', borderRadius: 999 },
  logoBox: { alignSelf: 'center', width: 68, height: 68, borderRadius: 18, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginBottom: space.md },
  brand: { fontSize: 36, color: '#0F172A', textAlign: 'center', lineHeight: 44 },
  sub: { fontSize: 18, color: colors.primary, textAlign: 'center', marginBottom: space.xl, marginTop: -4 },
  card: { padding: space.sm },
  title: { fontSize: 20, color: '#0F172A', textAlign: 'center', marginBottom: space.lg },
  label: { fontSize: 13, color: '#334155', marginTop: space.lg, marginBottom: space.xs },
  input: { minHeight: 52, marginTop: space.md, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: radius.md, paddingHorizontal: space.md, fontSize: 16, color: '#0F172A' },
  inputErr: { borderColor: colors.danger },
  pwRow: { flexDirection: 'row', alignItems: 'center' },
  help: { fontSize: 13, color: '#64748B', textAlign: 'center', marginBottom: space.sm, lineHeight: 19 },
  forgotWrap: { alignSelf: 'center', marginTop: space.lg, paddingVertical: space.xs },
  forgotTop: { alignSelf: 'flex-end', marginTop: 6 },
  forgotTopText: { color: colors.primary, fontSize: 13 },
  forgot: { color: colors.primary, fontSize: 14 },
  lead: { marginRight: space.sm },
  err: { color: colors.danger, fontSize: 13, marginTop: space.xs },
});
