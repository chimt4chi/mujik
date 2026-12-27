/** Talking to Mujik, or humming to it (voice.ts). The wave follows the voice; while somebody hums it fills up like the seek bar does. */
import React, { useEffect, useState } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Track } from './api';
import { HUM_SECONDS } from './hearing';
import { Icon } from './icon';
import { Enter, Melt, Press, calm } from './motion';
import { actFor, press, useKeys } from './shortcuts';
import { SPEAKS } from './speak';
import { peek } from './store';
import { Art, C, F, IconBtn, IconName, sky, useWide } from './ui';
import { setPlayerOpen } from './video';
import { Conversation, Phase, Talk, converse, useVoice } from './voice';
import { TONGUES } from './wishes';

const NATIVE = Platform.OS !== 'web';
/** How long until something else may open over the app: iPhones show nothing new while this screen is still fading out. */
const AFTER = Platform.OS === 'ios' ? 500 : 60;
const BARS = 35, DARK = '#1A0F14';
const GLOW: Record<Phase, string> = { idle: '#5B3A8C', listening: '#FF6B5B', humming: '#FFB547', thinking: '#7A3BFF', speaking: '#FF7EB6' };
/** How far the bars move by themselves. */
const SWAY: Record<Phase, number> = { idle: 0.03, listening: 0.05, humming: 0.05, thinking: 0.34, speaking: 0.26 };
/** How much each bar follows the voice: most in the middle, and no two neighbours alike. */
const FOLLOW = Array.from({ length: BARS }, (_, i) => Math.exp(-(((i - (BARS - 1) / 2) / (BARS * 0.3)) ** 2)) * (0.55 + 0.45 * Math.abs(Math.sin(i * 2.4))));
const STEPS = Array.from({ length: 9 }, (_, i) => i / 8);

export function Sound({ level, phase, hums, height }: { level: Animated.Value; phase: Phase; /** another number each time humming begins */ hums: number; height: number }) {
  const [beat] = useState(() => new Animated.Value(0));
  const busy = phase === 'thinking' || phase === 'speaking';
  useEffect(() => {
    if (calm()) return;
    const loop = Animated.loop(Animated.timing(beat, { toValue: 1, duration: busy ? 1300 : 3200, easing: Easing.linear, useNativeDriver: NATIVE }));
    beat.setValue(0); loop.start();
    return () => loop.stop();
  }, [beat, busy]);
  const humming = phase === 'humming';
  const [full, setFull] = useState(0);
  useEffect(() => {
    if (!humming) return;
    const from = Date.now(), step = () => setFull(Math.min(BARS, Math.floor(((Date.now() - from) / 1000 / HUM_SECONDS) * BARS) + 1)), t = setInterval(step, (HUM_SECONDS * 1000) / BARS);
    const first = setTimeout(step, 0);
    return () => { clearInterval(t); clearTimeout(first); };
  }, [humming, hums]);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, height }}>
      {FOLLOW.map((f, i) => {
        const own = beat.interpolate({ inputRange: STEPS, outputRange: STEPS.map((s) => 0.07 + SWAY[phase] * (0.35 + f * 0.65) * (0.5 + 0.5 * Math.sin((s - i / 13) * Math.PI * 2))) });
        const on = humming ? i < full : phase !== 'idle';
        return <Animated.View key={i} style={{ width: 5, height, borderRadius: 3, backgroundColor: on ? sky(i / (BARS - 1)) : 'rgba(247,241,255,0.2)', transform: [{ scaleY: Animated.add(own, Animated.multiply(level, f * 0.72)) }] }} />;
      })}
    </View>
  );
}

export function VoiceScreen() {
  const how = useVoice();
  return how && <Voice how={how} />;
}

function Voice({ how }: { how: 'talk' | 'hum' }) {
  const wide = useWide(), insets = useSafeAreaInsets();
  const [t, setT] = useState<Talk | null>(null);
  const [level] = useState(() => new Animated.Value(0));
  const [c] = useState<Conversation>(() => converse(setT, (n) => Animated.timing(level, { toValue: n, duration: 110, useNativeDriver: NATIVE }).start(), () => { if (!wide) setTimeout(() => setPlayerOpen(true), AFTER); }));
  const [tongues, setTongues] = useState(false);
  useEffect(() => { void c.start(how); return () => c.leave(); }, [c, how]);

  const phase = t?.phase ?? 'idle', hears = phase === 'listening' || phase === 'humming';
  const mic = () => { if (hears) c.enough(); else if (phase === 'thinking') c.quiet(); else c.talk(); };
  useKeys((key) => {
    if (key === 'escape') c.leave(); else if (key === ' ') mic();
    return key === ' ' || key === 'escape' || !!actFor(key); // none of them reaches the player underneath
  });
  const type = () => { c.leave(); setTimeout(() => press('ctrl+k'), AFTER + 190); };

  const saying = phase === 'listening' && t?.words ? t.words : '';
  const big = saying || t?.me || '', songs = !saying ? t?.songs ?? [] : [], first = !t?.you && !saying;
  const tongue = TONGUES.find(([code]) => code === t?.tongue)?.[1] ?? '';
  const body = (
    <View style={wide ? { width: '100%', maxWidth: 620, height: 640, maxHeight: '100%', borderRadius: 32, overflow: 'hidden', backgroundColor: C.panel } : { flex: 1, backgroundColor: C.bg }}>
      <Melt colors={[`${GLOW[phase]}66`, 'rgba(21,16,30,0)']} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 380 }} />
      <View style={{ flex: 1, paddingTop: wide ? 14 : insets.top + 8, paddingBottom: wide ? 22 : insets.bottom + 18 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 20, paddingRight: 12 }}>
          <Press accessibilityRole="button" accessibilityLabel={`Listening for ${tongue}. Change language`} onPress={() => { c.quiet(); setTongues((x) => !x); }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 38, paddingHorizontal: 14, borderRadius: 19, backgroundColor: 'rgba(247,241,255,0.1)' }}>
            <Icon name="language-outline" size={16} color={C.text} />
            <Text style={{ color: C.text, fontSize: 14, fontWeight: '700' }}>{tongue || ' '}</Text>
          </Press>
          <View style={{ flex: 1 }} />
          {SPEAKS && <IconBtn name={t?.mute ? 'volume-mute' : 'volume-high'} label={t?.mute ? 'Answer aloud' : 'Answer silently'} size={22} color={C.text} onPress={() => c.setMute(!t?.mute)} />}
          <IconBtn name="close" label="Close" size={24} color={C.text} onPress={() => c.leave()} />
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: songs.length ? 'flex-start' : 'center', paddingHorizontal: 24, paddingVertical: 16 }} showsVerticalScrollIndicator={false}>
          {tongues ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
              {TONGUES.map(([code, name]) => (
                <Press key={code} accessibilityRole="button" accessibilityLabel={name} onPress={() => { setTongues(false); c.speakIn(code); }}
                  style={{ height: 44, paddingHorizontal: 18, borderRadius: 22, justifyContent: 'center', backgroundColor: code === t?.tongue ? C.green : 'rgba(247,241,255,0.1)' }}>
                  <Text style={{ color: code === t?.tongue ? DARK : C.text, fontSize: 15, fontWeight: '700' }}>{name}</Text>
                </Press>
              ))}
            </View>
          ) : (
            <>
              {!!t?.you && !saying && <Text numberOfLines={2} style={{ color: C.dim, fontSize: 15, lineHeight: 21, textAlign: 'center', marginBottom: 10 }}>{t.you === '♪' ? 'You hummed a tune' : `“${t.you}”`}</Text>}
              <Enter key={saying ? 'saying' : big} y={12} ms={320}>
                <Text accessibilityLiveRegion="polite" style={{ color: C.text, fontSize: big.length > 70 ? 22 : 28, lineHeight: big.length > 70 ? 29 : 35, fontFamily: F.display, letterSpacing: -0.6, textAlign: 'center' }}>
                  {phase === 'thinking' ? (t?.you === '♪' ? 'Searching for that tune' : 'One moment') : big || ' '}
                </Text>
              </Enter>
              {first && phase === 'listening' && <Examples ask={c.wish} hum={!!t?.canHum} />}
              <View style={{ marginTop: songs.length ? 18 : 0, gap: 4 }}>
                {phase !== 'thinking' && songs.map((s, i) => <Enter key={s.id} i={i} y={10}><Found t={s} main={i === 0} onPress={() => c.choose(s)} /></Enter>)}
              </View>
            </>
          )}
        </ScrollView>

        <Sound level={level} phase={phase} hums={t?.hums ?? 0} height={songs.length && !wide ? 56 : 84} />
        <Text style={{ color: C.dim, fontSize: 13, fontWeight: '600', textAlign: 'center', marginTop: 8, height: 18 }}>
          {phase === 'listening' ? 'Listening' : phase === 'humming' ? 'Hum, whistle or sing' : phase === 'idle' ? 'Tap to talk' : ' '}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 26, marginTop: 14 }}>
          {t?.canHum ? <Side icon="musical-notes" label="Hum" on={phase === 'humming'} onPress={c.hum} /> : <View style={{ width: 68 }} />}
          <Mic level={level} hears={hears} thinking={phase === 'thinking'} onPress={mic} />
          <Side icon="search" label="Type" onPress={type} />
        </View>
        <Text style={{ color: C.faint, fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 16, marginHorizontal: 32, opacity: first ? 1 : 0 }}>
          What you say or hum goes to online services that work out the song. Mujik doesn’t keep it.
        </Text>
      </View>
    </View>
  );
  return (
    <Modal visible transparent={wide} animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => c.leave()}>
      {wide ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.62)' }}>
        <Pressable accessibilityLabel="Close" onPress={() => c.leave()} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
        {body}
      </View> : body}
    </Modal>
  );
}

/** Things to say, which can be pressed as well. */
function Examples({ ask, hum }: { ask: (words: string) => void; hum: boolean }) {
  const [list] = useState(() => { const by = peek().favs[0]?.artist.split(/,| & /)[0]; return ['Play something calm', by ? `Play songs by ${by}` : 'Play today’s top songs']; });
  return (
    <View style={{ alignItems: 'center', gap: 10, marginTop: 26 }}>
      {[...list, ...(hum ? ['I want to hum a tune'] : [])].map((x, i) => (
        <Enter key={x} i={i + 2} y={8}>
          <Press accessibilityRole="button" onPress={() => ask(x)} style={{ minHeight: 40, paddingHorizontal: 18, paddingVertical: 9, borderRadius: 20, backgroundColor: 'rgba(247,241,255,0.08)' }}>
            <Text style={{ color: C.dim, fontSize: 15, fontWeight: '600' }}>{x}</Text>
          </Press>
        </Enter>
      ))}
    </View>
  );
}

function Found({ t, main, onPress }: { t: Track; main: boolean; onPress: () => void }) {
  const size = main ? 64 : 48;
  return (
    <Press accessibilityRole="button" accessibilityLabel={`Play ${t.title} by ${t.artist}`} onPress={onPress} depth={0.98}
      style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 10, borderRadius: 22, backgroundColor: main ? 'rgba(247,241,255,0.1)' : hovered ? 'rgba(247,241,255,0.06)' : 'transparent' })}>
      <Art uri={t.art} seed={t.title} by={t.artist} size={size} radius={main ? 16 : 12} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: C.text, fontSize: main ? 18 : 16, fontWeight: '700' }}>{t.title}</Text>
        <Text numberOfLines={1} style={{ color: C.dim, fontSize: 14, marginTop: 2 }}>{t.artist}</Text>
      </View>
      <View style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: main ? C.green : 'transparent' }}>
        <Icon name="play" size={20} color={main ? DARK : C.dim} />
      </View>
    </Press>
  );
}

function Side({ icon, label, on, onPress }: { icon: IconName; label: string; on?: boolean; onPress: () => void }) {
  return (
    <Press accessibilityRole="button" accessibilityLabel={label === 'Hum' ? 'Hum a tune' : 'Type instead'} onPress={onPress} style={{ width: 68, alignItems: 'center', gap: 6 }}>
      <View style={{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? C.amber : 'rgba(247,241,255,0.1)' }}><Icon name={icon} size={22} color={on ? DARK : C.text} /></View>
      <Text style={{ color: on ? C.amber : C.dim, fontSize: 13, fontWeight: '700' }}>{label}</Text>
    </Press>
  );
}

function Mic({ level, hears, thinking, onPress }: { level: Animated.Value; hears: boolean; thinking: boolean; onPress: () => void }) {
  return (
    <View style={{ width: 84, height: 84, marginBottom: 20, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{ position: 'absolute', width: 84, height: 84, borderRadius: 42, backgroundColor: C.green, opacity: hears ? 0.28 : 0, transform: [{ scale: level.interpolate({ inputRange: [0, 1], outputRange: [1, 1.32] }) }] }} />
      <Press accessibilityRole="button" accessibilityLabel={hears ? 'That was all' : thinking ? 'Stop' : 'Talk'} onPress={onPress} depth={0.9}
        style={{ width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center', backgroundColor: C.green }}>
        <Icon name={hears || thinking ? 'stop' : 'mic'} size={34} color={DARK} />
      </Press>
    </View>
  );
}
