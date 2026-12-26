/** What someone sees who opens a link to a song (sent.ts): the song, and a button to play it. It never starts by itself. */
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Track, getReady, sentSong } from './api';
import { Icon } from './icon';
import { Loader } from './loading';
import { Enter, Press } from './motion';
import { Sent, sentDone, useSent } from './sent';
import { useStore } from './store';
import { Art, C, F, Heart, IconBtn, softPair, useWide } from './ui';
import { setPlayerOpen } from './video';

export function SentSong() {
  const sent = useSent();
  return sent && <Offer key={`${sent.id}|${sent.title}`} sent={sent} />;
}

function Offer({ sent }: { sent: Sent }) {
  const { playRadio, enqueue, current, notify } = useStore('playRadio', 'enqueue', 'current', 'notify');
  const wide = useWide();
  const [t, setT] = useState<Track | null | undefined>(undefined); // null: the link leads nowhere
  useEffect(() => {
    let live = true;
    sentSong(sent).then((x) => { if (live) { setT(x); getReady(x); } }, () => { if (live) setT(null); });
    return () => { live = false; };
  }, [sent]);
  const title = t?.title || sent.title, artist = t?.artist || sent.artist;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={sentDone}>
      <Pressable accessibilityLabel="Close" onPress={sentDone} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <Enter y={28} scale={0.94} ms={380} style={{ width: '100%', maxWidth: 360 }}>
          <Pressable onPress={() => {}} style={{ borderRadius: 32, overflow: 'hidden', backgroundColor: C.panel, cursor: 'auto' } as object}>
            <LinearGradient colors={[softPair(title, 0.6)[0], C.panel]} style={{ padding: 24, alignItems: 'center' }}>
              <View style={{ alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: -8, marginRight: -10, marginBottom: 12 }}>
                <Text style={{ color: C.text, fontSize: 15, fontWeight: '800' }}>{t === null ? 'Song not found' : 'Shared with you'}</Text>
                <IconBtn name="close" label="Close" size={22} color={C.text} onPress={sentDone} />
              </View>
              {t === null ? <Text style={{ alignSelf: 'stretch', color: C.dim, fontSize: 15, lineHeight: 22 }}>This link doesn’t lead to a song. Ask for it again, or search for the song.</Text> : (
                <>
                  <Enter key={t ? 'song' : 'names'} y={0} scale={0.92} ms={420} off={!t}><Art uri={t?.art} seed={title} by={t ? artist : undefined} size={232} radius={26} /></Enter>
                  <Text numberOfLines={2} style={{ color: C.text, fontSize: 25, lineHeight: 30, fontFamily: F.display, letterSpacing: -0.6, textAlign: 'center', marginTop: 20 }}>{title || ' '}</Text>
                  <Text numberOfLines={1} style={{ color: C.dim, fontSize: 15, marginTop: 4 }}>{artist || ' '}</Text>
                  <View style={{ alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 20 }}>
                    <Press accessibilityRole="button" accessibilityLabel="Play" disabled={!t} onPress={() => { playRadio(t!); sentDone(); if (!wide) setPlayerOpen(true); }}
                      style={{ flex: 1, height: 52, borderRadius: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: C.green }}>
                      {t ? <><Icon name="play" size={20} color="#1A0F14" /><Text style={{ color: '#1A0F14', fontSize: 16, fontWeight: '800' }}>Play</Text></> : <Loader size={22} color="#1A0F14" />}
                    </Press>
                    {!!t && !!current && <IconBtn name="list" label="Add to queue" size={24} color={C.text} onPress={() => { enqueue(t); sentDone(); notify('Added to your queue'); }} style={{ width: 52, height: 52 }} />}
                    {!!t && <Heart t={t} size={26} color={C.text} />}
                  </View>
                </>
              )}
            </LinearGradient>
          </Pressable>
        </Enter>
      </Pressable>
    </Modal>
  );
}
