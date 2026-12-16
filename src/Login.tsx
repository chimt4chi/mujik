import React, { useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { signIn } from './auth';
import { C } from './ui';

const field = { color: C.text, fontSize: 16, backgroundColor: '#2B2142', borderRadius: 6, paddingHorizontal: 14, paddingVertical: 13, outlineStyle: 'none' } as object;

/** Email or phone number + password. Nothing is verified, and an account is created the first time a number/address signs in. */
export function Login() {
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async () => {
    if (busy) return;
    setBusy(true); setErr('');
    try { await signIn(id, pw); } catch (e: any) { setErr(e?.message || 'Couldn’t sign in.'); setBusy(false); }
  };
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <View style={{ width: '100%', maxWidth: 400, backgroundColor: C.panel, borderRadius: 12, padding: 28, gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="musical-notes" size={22} color="#1A0F14" />
          </View>
          <Text style={{ color: C.text, fontSize: 26, fontWeight: '900', letterSpacing: -0.6 }}>Mujik</Text>
        </View>
        <Text style={{ color: C.text, fontSize: 20, fontWeight: '800' }}>Sign in</Text>
        <Text style={{ color: C.dim, fontSize: 14, lineHeight: 20, marginBottom: 12 }}>Your playlists, liked songs and history are saved to your account. New here? Just sign in and your account is created.</Text>
        <Text style={{ color: C.dim, fontSize: 11, fontWeight: '800', letterSpacing: 1.4, marginTop: 4 }}>EMAIL OR PHONE NUMBER</Text>
        <TextInput value={id} onChangeText={setId} placeholder="you@example.com or +91 98765 43210" placeholderTextColor={C.faint}
          autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" style={field} onSubmitEditing={submit} />
        <Text style={{ color: C.dim, fontSize: 11, fontWeight: '800', letterSpacing: 1.4, marginTop: 10 }}>PASSWORD</Text>
        <TextInput value={pw} onChangeText={setPw} placeholder="Password" placeholderTextColor={C.faint} secureTextEntry autoCapitalize="none"
          textContentType="password" style={field} onSubmitEditing={submit} />
        <Text style={{ color: C.faint, fontSize: 12, marginTop: 4 }}>For now every account uses the password 123456.</Text>
        {!!err && <Text style={{ color: '#ff6b6b', fontSize: 14, marginTop: 8 }}>{err}</Text>}
        <Pressable onPress={submit} disabled={busy || !id.trim() || !pw}
          style={{ marginTop: 16, backgroundColor: C.green, borderRadius: 24, paddingVertical: 13, alignItems: 'center', opacity: busy || !id.trim() || !pw ? 0.5 : 1 }}>
          {busy ? <ActivityIndicator color="#1A0F14" /> : <Text style={{ color: '#1A0F14', fontWeight: '800', fontSize: 15 }}>Continue</Text>}
        </Pressable>
      </View>
    </View>
  );
}