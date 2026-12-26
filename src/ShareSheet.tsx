/** Sharing a song: a link to it, and a picture of it or of lines the listener picks from its lyrics. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Modal, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Lyrics, Track, findCover, getLyrics, lyricsIn, lyricsNow } from './api';
import { artAt } from './art';
import { CARD_W, CardOf, LOOKS, cardH } from './card';
import { Picture, canDraw, drawCard } from './draw';
import { LINK_LABEL, PAIRS, WAYS, Way, handLink, handPicture } from './hand';
import { Icon } from './icon';
import { Loader } from './loading';
import { note } from './log';
import { Enter, Press } from './motion';
import { shown } from './position';
import { heard, songLink } from './sent';
import { useStore } from './store';
import { after } from './timers';
import { Art, C, F, IconBtn, IconName, softPair, useLetters, useWide } from './ui';

const MOST = 5; // lines on one picture
const SITE = 'mujik-tau.vercel.app';
const LABELS: Record<Way, [IconName, string]> = { both: ['share-outline', PAIRS ? 'Share song' : 'Share poster'], copy: ['copy-outline', 'Copy poster'], save: ['download-outline', 'Save poster'], link: ['link-outline', LINK_LABEL] };
/** What was chosen last time is offered again. */
const last = { look: 0, tall: false };

type Line = { /** its place in the lyrics */ i: number; text: string; t?: number };
/** The song's lines, in the letters the listener reads them in. undefined: not here yet; none: there are no lyrics. */
function useLines(t: Track, secs: number): Line[] | undefined {
  const letters = useLetters();
  const [got, setGot] = useState<Lyrics | null | undefined>(() => lyricsNow(t, secs));
  useEffect(() => {
    let live = true;
    getLyrics(t, secs).then((l) => { if (live) setGot(l); }, () => { if (live) setGot(null); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the song decides
  }, [t.id, secs]);
  return useMemo(() => {
    if (!got) return got === null ? [] : undefined;
    const l = letters ? lyricsIn(got, letters) : got;
    const rows: { text: string; t?: number }[] = l.synced.length ? l.synced : l.plain.split('\n').map((text) => ({ text }));
    return rows.map((x, i) => ({ i, text: x.text.trim(), t: x.t })).filter((x) => x.text);
  }, [got, letters]);
}

/** One step back inside the window; false when there is none, and the window itself should close. */
let stepBack: (() => boolean) | null = null;
export const shareBack = () => !!stepBack?.();

export function ShareSheet({ t, line, onClose }: { t: Track; /** opened from this line of the lyrics; -1: from the lyrics, but no line of them */ line?: number; onClose: () => void }) {
  return <Modal visible transparent animationType="fade" onRequestClose={() => { if (!shareBack()) onClose(); }}><ShareBody t={t} line={line} onClose={onClose} /></Modal>;
}

/** What is inside the window. The menu of a song shows it in its own, because iPhones do not open one window from another that is closing. */
export function ShareBody({ t: song, line, onClose }: { t: Track; line?: number; onClose: () => void }) {
  const [t] = useState(song); // it stays this one when the next song starts meanwhile
  const wide = useWide(), insets = useSafeAreaInsets(), { width, height } = useWindowDimensions();
  const { current, duration } = useStore('current', 'duration');
  const [secs] = useState(() => (current?.id === t.id ? Math.round(duration) : 0)), [now] = useState(() => (current?.id === t.id ? shown.get() : 0));
  const lines = useLines(t, secs);
  const [picked, setPicked] = useState<number[]>(line === undefined || line < 0 ? [] : [line]);
  const [picking, setPicking] = useState(line !== undefined);
  const [look, setLook] = useState(last.look), [tall, setTall] = useState(last.tall);
  const [found, setFound] = useState('');
  useEffect(() => {
    let live = true;
    if (!t.art) findCover(t.title, t.artist).then((u) => { if (live) setFound(u); }, () => {});
    return () => { live = false; };
  }, [t.art, t.title, t.artist]);
  useEffect(() => { last.look = look; last.tall = tall; }, [look, tall]);
  useEffect(() => {
    const step = () => { if (!picking || wide) return false; setPicking(false); return true; };
    stepBack = step;
    return () => { if (stepBack === step) stepBack = null; };
  }, [picking, wide]);

  /* the picture, drawn again after each change */
  const card = useMemo<CardOf>(() => {
    const chosen = (lines ?? []).filter((x) => picked.includes(x.i)), art = t.art || found, id = heard(t);
    // Google sometimes refuses a cover for a while, but not in every size, and YouTube has its own picture of the song
    const covers = [...(art ? [544, 302, 226].map((px) => artAt(art, px)) : []), id && `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, art].filter(Boolean);
    return {
      look: LOOKS[look], tall, title: t.title, artist: t.artist, tile: softPair(t.title, 0.65), site: SITE, face: F.display,
      covers: [...new Set(covers)], lines: chosen.map((x) => x.text),
      at: chosen.length ? chosen[0].t : now, length: chosen.length && chosen[0].t === undefined ? 0 : secs || t.ms / 1000,
    };
  }, [lines, picked, look, tall, t, found, now, secs]);
  const [made, setMade] = useState<{ of: CardOf; pic: Picture } | null>(null);
  const [failed, setFailed] = useState<CardOf | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    const stop = after(60, () => {
      drawCard(card).then((pic) => { if (live) setMade({ of: card, pic }); }, (e) => { note(`card failed: ${e?.message ?? e}`); if (live) setFailed(card); });
    });
    return () => { live = false; stop(); };
  }, [card, tries]);
  useEffect(() => () => { if (made?.pic.blob) URL.revokeObjectURL(made.pic.uri); }, [made]);
  const ready = made?.of === card, bad = failed === card && !ready;

  /* handing it over */
  const [said, setSaid] = useState<{ way: Way; text: string; ok: boolean } | null>(null);
  useEffect(() => (said ? after(2200, () => setSaid(null)) : undefined), [said]);
  const hand = (way: Way) => {
    note(`share ${way}`);
    const name = 'mujik-' + (t.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'song');
    (way === 'link' ? handLink(t.title, t.artist, songLink(t)) : handPicture(way, made!.pic, name, t.title, t.artist, songLink(t)))
      .then((text) => { if (text) setSaid({ way, text, ok: true }); }, (e) => { note(`share failed: ${e?.message ?? e}`); setSaid({ way, text: 'Try again', ok: false }); });
  };

  /* pieces */
  const ratio = CARD_W / cardH(tall);
  const room = wide ? { w: 400, h: Math.min(720, height - 64) - 72 } : { w: width - 56, h: height - insets.top - insets.bottom - 324 };
  const w = Math.round(Math.max(120, Math.min(room.w, room.h * ratio))), h = Math.round(w / ratio);
  const preview = (
    <View style={{ width: w, height: h, borderRadius: 22, overflow: 'hidden', backgroundColor: C.cardHover, ...(Platform.OS === 'web' ? ({ boxShadow: '0 18px 50px rgba(0,0,0,0.45)' } as object) : { elevation: 12 }) }}>
      {!!made && made.of.tall === tall && <Image accessibilityLabel={card.lines.length ? 'The poster, with the lines you picked' : 'The poster of the song'} source={{ uri: made.pic.uri }} fadeDuration={0} style={{ width: w, height: h }} />}
      {!ready && !bad && (!made || made.of.tall !== tall) && <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' }}><Loader size={30} /></View>}
      {bad && (
        <Pressable accessibilityRole="button" onPress={() => { setFailed(null); setTries((n) => n + 1); }} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: C.cardHover }}>
          <Text style={{ color: C.text, textAlign: 'center', fontSize: 15, lineHeight: 22 }}>The poster could not be drawn.{'\n'}<Text style={{ color: C.green, fontWeight: '800' }}>Try again</Text></Text>
        </Pressable>
      )}
    </View>
  );
  const dot = wide ? 24 : 30; // all of them fit on a computer, where sideways scrolling is awkward
  const styles = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flexDirection: 'row', borderRadius: 14, backgroundColor: C.cardHover, padding: 3 }}>
        {([false, true] as const).map((x) => (
          <Pressable key={String(x)} accessibilityRole="button" accessibilityLabel={x ? 'Tall, for a story' : 'For a post'} accessibilityState={{ selected: tall === x }} onPress={() => setTall(x)}
            style={{ width: 38, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: tall === x ? 'rgba(247,241,255,0.16)' : 'transparent' }}>
            <View style={{ width: x ? 11 : 15, height: 19, borderRadius: 3.5, borderWidth: 1.8, borderColor: tall === x ? C.text : C.faint }} />
          </Pressable>
        ))}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: wide ? 3 : 6, alignItems: 'center' }}>
        {LOOKS.map((x, i) => (
          <Press key={x.name} accessibilityRole="button" accessibilityLabel={`${x.name} background`} accessibilityState={{ selected: look === i }} onPress={() => setLook(i)}
            style={{ width: dot + 10, height: dot + 10, borderRadius: 20, borderWidth: 2, borderColor: look === i ? C.text : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
            {x.cover ? <Art uri={t.art || found} seed={t.title} by={t.artist} size={dot} round /> : <LinearGradient colors={[x.from, x.to]} style={{ width: dot, height: dot, borderRadius: 15 }} />}
          </Press>
        ))}
      </ScrollView>
    </View>
  );
  const actions = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {WAYS.map((way, i) => {
        const [icon, usual] = LABELS[way], label = way === 'both' && PAIRS && card.lines.length ? 'Share lyrics' : usual, done = said?.way === way ? said : null, off = way !== 'link' && !ready, main = i === 0, color = main ? '#1A0F14' : C.text;
        return (
          <Press key={way} accessibilityRole="button" accessibilityLabel={label} disabled={off} onPress={() => hand(way)}
            style={{ flexGrow: 1, flexBasis: main && WAYS.length > 2 ? '100%' : '40%', height: 50, borderRadius: 25, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, backgroundColor: main ? C.green : C.cardHover, opacity: off ? 0.5 : 1 }}>
            <Icon name={done ? (done.ok ? 'checkmark' : 'refresh') : icon} size={18} color={color} />
            <Text numberOfLines={1} style={{ color, fontSize: 15, fontWeight: '800' }}>{done ? done.text : label}</Text>
          </Press>
        );
      })}
    </View>
  );
  const list = <LineList lines={lines} picked={picked} setPicked={setPicked} />;

  if (wide) return (
    <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 32 }}>
      <Enter y={24} scale={0.97} ms={300} style={{ width: '100%', maxWidth: 920 }}>
        <Pressable onPress={() => {}} style={{ flexDirection: 'row', height: Math.min(720, height - 64), backgroundColor: C.panel, borderRadius: 32, overflow: 'hidden', cursor: 'auto' } as object}>
          <View style={{ width: 472, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg }}>{preview}</View>
          <View style={{ flex: 1, minWidth: 0, padding: 24, paddingTop: 18, gap: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginRight: -8 }}>
              <Text style={{ color: C.text, fontSize: 24, fontFamily: F.display, letterSpacing: -0.5 }}>Share</Text>
              <IconBtn name="close" label="Close" size={24} color={C.text} onPress={onClose} />
            </View>
            {list}
            {styles}
            {actions}
          </View>
        </Pressable>
      </Enter>
    </Pressable>
  );
  const head = (left: IconName, back: () => void, title: string, right?: React.ReactNode) => (
    <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12 }}>
      <View style={{ width: 76, alignItems: 'flex-start' }}><IconBtn name={left} label={left === 'close' ? 'Close' : 'Back'} size={26} color={C.text} onPress={back} /></View>
      <Text numberOfLines={1} style={{ flex: 1, textAlign: 'center', color: C.text, fontSize: 17, fontFamily: F.displayB }}>{title}</Text>
      <View style={{ width: 76, alignItems: 'flex-end' }}>{right}</View>
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top, paddingBottom: insets.bottom + 14 }}>
      {picking ? (
        <Enter key="lines" x={24} y={0} ms={260} style={{ flex: 1 }}>
          {head('chevron-back', () => setPicking(false), 'Lyrics', (
            <Pressable accessibilityRole="button" onPress={() => setPicking(false)} hitSlop={8} style={{ paddingHorizontal: 12, paddingVertical: 8 }}><Text style={{ color: C.green, fontSize: 16, fontWeight: '800' }}>Done</Text></Pressable>
          ))}
          <View style={{ flex: 1, paddingHorizontal: 16 }}>{list}</View>
        </Enter>
      ) : (
        <Enter key="card" x={line === undefined ? 0 : -24} y={0} ms={260} style={{ flex: 1 }}>
          {head('close', onClose, 'Share')}
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>{preview}</View>
          <View style={{ paddingHorizontal: 20, gap: 14 }}>
            <Press accessibilityRole="button" disabled={!lines?.length} onPress={() => setPicking(true)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, height: 50, paddingHorizontal: 16, borderRadius: 18, backgroundColor: C.panel, opacity: lines?.length ? 1 : 0.6 }}>
              <Icon name="reader-outline" size={20} color={card.lines.length ? C.green : C.dim} />
              <Text numberOfLines={1} style={{ flex: 1, color: C.text, fontSize: 15, fontWeight: '700' }}>
                {!lines ? 'Looking for the lyrics…' : !lines.length ? 'No lyrics for this song' : card.lines.length ? `${card.lines.length} ${card.lines.length === 1 ? 'line' : 'lines'} of the lyrics` : 'Add lyrics'}
              </Text>
              {card.lines.length > 0 ? <IconBtn name="close" label="Remove the lyrics" size={18} onPress={() => setPicked([])} style={{ marginRight: -10 }} /> : !!lines?.length && <Icon name="chevron-forward" size={18} color={C.dim} />}
            </Press>
            {styles}
            {actions}
          </View>
        </Enter>
      )}
    </View>
  );
}

/** The lyrics, to pick from. It opens where the first picked line is. */
function LineList({ lines, picked, setPicked }: { lines: Line[] | undefined; picked: number[]; setPicked: (p: number[]) => void }) {
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null), placed = useRef(false);
  const [full, setFull] = useState(false);
  const count = (lines ?? []).filter((x) => picked.includes(x.i)).length;
  const start = lines?.find((x) => x.i >= (picked[0] ?? Infinity))?.i;
  if (!lines) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Loader size={28} /></View>;
  if (!lines.length) return <View style={{ flex: 1, justifyContent: 'center' }}><Text style={{ color: C.dim, fontSize: 15, lineHeight: 22, textAlign: 'center' }}>There are no lyrics for this song.{'\n'}You can still share its poster.</Text></View>;
  const tap = (i: number) => {
    if (picked.includes(i)) { setPicked(picked.filter((x) => x !== i)); setFull(false); } else if (count >= MOST) setFull(true);
    else setPicked([...picked, i]);
  };
  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', height: 30, paddingHorizontal: 4, marginBottom: 6 }}>
        <Text style={{ flex: 1, color: full ? C.amber : C.dim, fontSize: 13.5, fontWeight: '700' }}>{full ? `That’s all: ${MOST} lines fit on a poster` : count ? `${count} of ${MOST} lines` : `Pick up to ${MOST} lines`}</Text>
        {count > 0 && <Pressable accessibilityRole="button" hitSlop={8} onPress={() => { setPicked([]); setFull(false); }}><Text style={{ color: C.text, fontSize: 13.5, fontWeight: '700' }}>Clear</Text></Pressable>}
      </View>
      <ScrollView ref={scroll} showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 4, paddingBottom: 24 }}>
        {lines.map((x) => {
          const on = picked.includes(x.i);
          return (
            <Pressable key={x.i} accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => tap(x.i)}
              onLayout={(e) => { if (x.i === start && !placed.current) { placed.current = true; scroll.current?.scrollTo({ y: Math.max(0, e.nativeEvent.layout.y - 110), animated: false }); } }}
              style={({ hovered, pressed }: any) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: on ? 'rgba(255,107,91,0.17)' : hovered || pressed ? 'rgba(247,241,255,0.06)' : 'transparent' })}>
              <Text style={{ flex: 1, color: on ? C.text : 'rgba(247,241,255,0.62)', fontSize: 18, lineHeight: 25, fontFamily: F.displayB }}>{x.text}</Text>
              <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 0 : 1.6, borderColor: 'rgba(247,241,255,0.22)', backgroundColor: on ? C.green : 'transparent' }}>{on && <Icon name="checkmark" size={14} color="#1A0F14" />}</View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Opens the window, or hands over the link at once where no picture can be made. */
export function ShareButton({ t, line, size, color }: { t: Track; line?: number; size?: number; color?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconBtn name="share-outline" label="Share" size={size} color={color} onPress={() => { if (canDraw) setOpen(true); else void handLink(t.title, t.artist, songLink(t)).catch(() => {}); }} />
      {open && <ShareSheet t={t} line={line} onClose={() => setOpen(false)} />}
    </>
  );
}
