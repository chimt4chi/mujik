import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Buttons, Shown } from './lockscreen';

/**
 * The song and its buttons outside the page: on the lock screen of Windows and Android, media keys, headphones. The browser gives them
 * to the part of the page that makes the sound, the outermost if there are several. For most songs that is YouTube's frame, which knows
 * of no next or previous song. So a silent clip plays in the page itself for as long as the song is on, and the buttons come to us.
 * (Firefox wants to hear something first: there only play and pause work.)
 */
const nav = typeof navigator === 'undefined' ? undefined : navigator, session = nav?.mediaSession;
const ua = nav?.userAgent ?? '', apple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && nav!.maxTouchPoints > 1);
/** Phones pause a page that is out of sight, computers do not: there it was the listener, on the lock screen or with a media key. */
export const pausedWhenAway = apple || /Android/.test(ua);

let clip: HTMLAudioElement | null = null;
/** Ten seconds, over and over (under five, browsers take it for a sound effect). Not on an iPhone, where only one thing may play at a time. */
function silence() {
  if (clip || apple) return clip;
  const rate = 8000, size = 10 * rate, wav = new DataView(new ArrayBuffer(44 + size));
  const text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) wav.setUint8(at + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); wav.setUint32(4, 36 + size, true); text(8, 'WAVEfmt '); wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true); wav.setUint16(22, 1, true); wav.setUint32(24, rate, true); wav.setUint32(28, rate, true); // plain sound, one channel
  wav.setUint16(32, 1, true); wav.setUint16(34, 8, true); text(36, 'data'); wav.setUint32(40, size, true); // 8 bits, of which 128 is silence
  new Uint8Array(wav.buffer, 44).fill(128);
  clip = new Audio(URL.createObjectURL(new Blob([wav.buffer], { type: 'audio/wav' })));
  clip.loop = true;
  return clip;
}

export function useLockScreen({ track, on, sounding, pos, dur }: Shown, buttons: Buttons) {
  const todo = useRef(buttons), told = useRef({ pos: 0, at: 0, key: '' });
  useLayoutEffect(() => { todo.current = buttons; });

  useEffect(() => {
    const set = (name: MediaSessionAction, f: MediaSessionActionHandler) => { try { session?.setActionHandler(name, f); } catch { /* not in this browser */ } };
    set('pause', () => todo.current.press(false));
    set('play', () => todo.current.press(true));
    set('nexttrack', () => todo.current.next());
    set('previoustrack', () => todo.current.prev());
    set('seekto', (e) => { if (e.seekTime != null) todo.current.seek(e.seekTime); });
  }, []);

  // It has to stop after the song, never before: of two things on a page, Chrome forgets the one that is paused first.
  const run = on || sounding, heard = useRef(false);
  useEffect(() => {
    const was = heard.current;
    heard.current = sounding;
    if (run) { void silence()?.play().catch(() => {}); return; } // not allowed before the first click on the page; tried again when the song sounds
    if (was) { clip?.pause(); return; }
    const late = setTimeout(() => clip?.pause(), 900); // paused while a song loads: the one before it is still on its way out
    return () => clearTimeout(late);
  }, [run, sounding]);

  useEffect(() => {
    if (!session) return;
    session.metadata = track && new MediaMetadata({ title: track.title, artist: track.artist, album: track.album ?? '', artwork: track.art ? [{ src: track.art }] : [] });
  }, [track]);

  useEffect(() => {
    if (!session) return;
    session.playbackState = !track ? 'none' : on ? 'playing' : 'paused';
    const at = performance.now(), key = [track?.id, on, sounding, dur].join(), was = told.current;
    if (key === was.key && Math.abs(pos - was.pos - (sounding ? (at - was.at) / 1000 : 0)) < 1.5) return; // it counts on by itself
    told.current = { pos, at, key };
    try { session.setPositionState?.(dur > 0 ? { duration: dur, position: Math.min(pos, dur) } : undefined); } catch { /* only for show */ }
  }, [track, on, sounding, pos, dur]);
}
