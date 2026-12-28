import React, { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { MyReport, myReports, platformText, sendReport } from './bugs';
import { crash, crashesOff, logText, setCrashes } from './log';
import { Enter, Press } from './motion';
import { C, F, IconBtn, Pill } from './ui';

export const AREAS = ['Playing songs', 'Lyrics', 'Video', 'Search', 'Downloads', 'Other devices', 'How it looks', 'Something else'] as const;
const version = require('../version.json').version as string;

/** Tells the developer about something that does not work, together with what the app did last. */
export function ReportBug({ onClose, notify }: { onClose: () => void; notify: (m: string) => void }) {
  const [area, setArea] = useState<string>(AREAS[0]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const mounted = React.useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [open, setOpen] = useState(false); // what goes along
  const [log] = useState(() => logText(true));
  const [auto, setAuto] = useState(true);
  const [mine, setMine] = useState<MyReport[]>([]);
  useEffect(() => { void crashesOff().then((off) => setAuto(!off)); myReports().then(setMine).catch(() => {}); }, []);
  const can = text.trim().length > 3 && !sending;
  const send = async () => {
    if (!can) return;
    setSending(true);
    const timer = setTimeout(() => {
      if (!mounted.current) return;
      notify('Sending your report in the background…');
      onClose();
    }, 1500);
    try {
      const how = await sendReport(area, text.trim());
      if (how === 'refused') return notify('Your report wasn’t accepted. Please try again later.');
      notify(how === 'sent' ? 'Thanks! Your report has been sent.' : 'Your report was saved and will be sent later.');
      if (mounted.current) onClose();
    } catch {
      notify('Couldn’t save your report. Please try again.');
    } finally {
      clearTimeout(timer);
      setSending(false);
    }
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
        <Enter y={24} scale={0.96} ms={300} style={{ width: '100%', maxWidth: 520, maxHeight: '100%' }}>
        <Pressable onPress={() => {}} style={{ flexShrink: 1, backgroundColor: C.panel, borderRadius: 24, overflow: 'hidden' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 24, paddingRight: 12, paddingTop: 14 }}>
            <Text style={{ color: C.text, fontSize: 22, fontFamily: F.display }}>Report a bug</Text>
            <IconBtn name="close" size={24} color={C.text} onPress={onClose} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 6, paddingBottom: 22, gap: 14 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {AREAS.map((a) => <Pill key={a} label={a} active={a === area} onPress={() => setArea(a)} />)}
            </View>
            <TextInput value={text} onChangeText={setText} multiline maxLength={2000} accessibilityLabel="What went wrong?" placeholder="What went wrong? What did you do just before?" placeholderTextColor={C.faint}
              style={{ minHeight: 110, maxHeight: 200, color: C.text, fontSize: 16, lineHeight: 22, textAlignVertical: 'top', backgroundColor: C.bg, borderWidth: 1, borderColor: 'rgba(247,241,255,0.14)', borderRadius: 18, padding: 14, outlineStyle: 'none' } as object} />
            <View>
              <Pressable accessibilityRole="button" onPress={() => setOpen(!open)}>
                <Text style={{ color: C.dim, fontSize: 13, lineHeight: 19 }}>
                  The app’s version, your device and what the app did last go along, including the songs you played. <Text style={{ color: C.text, fontWeight: '700' }}>{open ? 'Hide it' : 'See it'}</Text>
                </Text>
              </Pressable>
              {open && (
                <ScrollView nestedScrollEnabled style={{ maxHeight: 180, marginTop: 10, borderRadius: 14, backgroundColor: C.bg }} contentContainerStyle={{ padding: 12 }}>
                  <Text selectable style={{ color: C.dim, fontSize: 11, lineHeight: 16, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' }}>{`Mujik ${version}, ${platformText()}\n\n${log || 'Nothing yet.'}`}</Text>
                </ScrollView>
              )}
            </View>
            <Press accessibilityLabel="Send" disabled={!can} onPress={() => { void send(); }} style={{ alignItems: 'center', justifyContent: 'center', height: 50, borderRadius: 25, backgroundColor: C.green, opacity: can || sending ? 1 : 0.45 }}>
              {sending ? <ActivityIndicator color="#1A0F14" /> : <Text style={{ color: '#1A0F14', fontSize: 16, fontWeight: '800' }}>Send</Text>}
            </Press>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <Text style={{ flex: 1, color: C.dim, fontSize: 13, lineHeight: 19 }}>Send a log by itself when the app crashes (without your songs)</Text>
              <Switch accessibilityLabel="Send crash logs" value={auto} onValueChange={(on) => { setAuto(on); void setCrashes(on); }} trackColor={{ true: C.green, false: '#4A3D6B' }} thumbColor="#fff" {...({ activeThumbColor: '#fff' } as object)} />
            </View>
            {mine.length > 0 && (
              <View style={{ gap: 10 }}>
                <Text style={{ color: C.amber, fontSize: 13, fontWeight: '800' }}>Your reports</Text>
                {mine.map((r) => (
                  <View key={r.id} style={{ flexDirection: 'row', gap: 12 }}>
                    <Text numberOfLines={2} style={{ flex: 1, color: C.text, fontSize: 14, lineHeight: 19 }}>{r.text}</Text>
                    <Text style={{ color: r.status === 'fixed' ? C.green : C.dim, fontSize: 13, fontWeight: '700' }}>{r.status === 'fixed' ? `Fixed${r.fixedIn ? ` in ${r.fixedIn}` : ''}` : r.status === 'open' ? 'Received' : 'Closed'}</Text>
                  </View>
                ))}
              </View>
            )}
          </ScrollView>
        </Pressable>
        </Enter>
      </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Instead of an empty screen when drawing fails: says so, writes it down for the developer, and starts afresh. */
export class Safe extends React.Component<{ children: React.ReactNode }, { broken: boolean; tries: number }> {
  state = { broken: false, tries: 0 };
  static getDerivedStateFromError() { return { broken: true }; }
  componentDidCatch(e: unknown, info: React.ErrorInfo) {
    const part = /at (\w+)|in (\w+)/.exec(info.componentStack ?? '');
    void crash(e, `screen ${part?.[1] ?? part?.[2] ?? ''}`.trim()).catch(() => {});
  }
  render() {
    if (!this.state.broken) return <React.Fragment key={this.state.tries}>{this.props.children}</React.Fragment>;
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 14 }}>
        <Text style={{ color: C.text, fontSize: 24, fontWeight: '800', textAlign: 'center' }}>That shouldn’t have happened</Text>
        <Text style={{ color: C.dim, fontSize: 15, lineHeight: 22, textAlign: 'center', maxWidth: 360 }}>Mujik ran into an error. It has been written down, so it can be fixed.</Text>
        <Pressable accessibilityRole="button" onPress={() => this.setState((s) => ({ broken: false, tries: s.tries + 1 }))} style={{ marginTop: 8, paddingHorizontal: 28, paddingVertical: 14, borderRadius: 999, backgroundColor: C.green }}>
          <Text style={{ color: '#1A0F14', fontSize: 16, fontWeight: '800' }}>Try again</Text>
        </Pressable>
      </View>
    );
  }
}
