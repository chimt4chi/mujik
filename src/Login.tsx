import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Loader } from './loading';
import { signIn, useSignInInfo } from './auth';
import { askedForApp } from './GetApp';
import { SHORT, openLegal } from './Legal';
import { Enter, Press } from './motion';
import { useSent } from './sent';
import { AppMark, Art, C, F, Field, Signature } from './ui';

/** Email or phone number + password. Nothing is verified, and an account is created the first time a number/address signs in. */
export function Login() {
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const info = useSignInInfo();
  const sent = useSent(), song = !askedForApp() && sent?.title ? sent : null; // came for a song that somebody shared
  const submit = async () => {
    if (busy) return;
    setBusy(true); setErr('');
    try { await signIn(id, pw); } catch (e: any) { setErr(e?.message || 'Couldn’t sign in.'); setBusy(false); }
  };
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <LinearGradient pointerEvents="none" colors={['rgba(122,59,255,0.28)', 'rgba(21,16,30,0)', 'rgba(255,107,91,0.2)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <Enter y={28} ms={560} style={{ width: '100%', maxWidth: 420, backgroundColor: C.panel, borderRadius: 32, padding: 32, gap: 8, borderWidth: 1, borderColor: 'rgba(247,241,255,0.08)' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <AppMark size={48} />
          <Text style={{ color: C.text, fontSize: 28, fontFamily: F.display, letterSpacing: -0.8 }}>Mujik</Text>
        </View>
        {song && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12, marginBottom: 10, borderRadius: 22, backgroundColor: C.cardHover }}>
            <Art seed={song.title} by={song.artist || song.title} size={60} radius={14} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: C.text, fontSize: 16, fontWeight: '800' }}>{song.title}</Text>
              <Text numberOfLines={1} style={{ color: C.dim, fontSize: 13, marginTop: 2 }}>{song.artist || 'Shared with you'}</Text>
            </View>
          </View>
        )}
        <Text style={{ color: C.text, fontSize: 30, fontFamily: F.display, letterSpacing: -0.8 }}>{askedForApp() ? 'Sign in to get the app' : song ? 'Sign in to listen' : 'Sign in'}</Text>
        <Text style={{ color: C.dim, fontSize: 14, lineHeight: 20, marginBottom: 12 }}>{askedForApp() ? 'Then pick your phone, computer or TV.' : 'Your playlists, liked songs and history are saved to your account.'}{info.signups ? ' New here? Just sign in and your account is created.' : ''}</Text>
        <Text style={{ color: C.dim, fontSize: 11, fontWeight: '800', letterSpacing: 1.4, marginTop: 4 }}>EMAIL OR PHONE NUMBER</Text>
        <Field value={id} onChangeText={setId} placeholder="you@example.com or +91 98765 43210"
          autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" onSubmitEditing={submit} />
        <Text style={{ color: C.dim, fontSize: 11, fontWeight: '800', letterSpacing: 1.4, marginTop: 10 }}>PASSWORD</Text>
        <Field value={pw} onChangeText={setPw} placeholder="Password" secureTextEntry autoCapitalize="none"
          textContentType="password" onSubmitEditing={submit} />
        <Text style={{ color: C.faint, fontSize: 12, lineHeight: 17, minHeight: 17, marginTop: 4 }}>{info.note}</Text>
        {!!err && <Text style={{ color: '#ff6b6b', fontSize: 14, marginTop: 8 }}>{err}</Text>}
        <Press onPress={submit} disabled={busy || !id.trim() || !pw}
          style={{ marginTop: 16, backgroundColor: C.green, borderRadius: 18, height: 52, justifyContent: 'center', alignItems: 'center', opacity: busy || !id.trim() || !pw ? 0.5 : 1 }}>
          {busy ? <Loader size={18} color="#1A0F14" /> : <Text style={{ color: '#1A0F14', fontWeight: '800', fontSize: 15 }}>Continue</Text>}
        </Press>
      </Enter>
      <Enter y={0} delay={350} ms={600}>
        <Signature style={{ marginTop: 22 }} />
        <Text style={{ color: C.dim, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 14, maxWidth: 420 }}>
          {SHORT} <Text accessibilityRole="button" onPress={openLegal} style={{ color: C.text, fontWeight: '700', textDecorationLine: 'underline' }}>Read the disclaimer</Text>
        </Text>
      </Enter>
      </ScrollView>
    </View>
  );
}