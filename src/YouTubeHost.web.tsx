import React, { useEffect, useRef } from 'react';
import { VIDEO_CROP, useVideoBadge, useVideoOpen, useVideoReady, useVideoRect, videoScroll } from './video';
import { isTV } from './tv';
import { yt } from './yt';

export function YouTubeHost() {
  useEffect(() => {
    const w = window as any;
    let player: any = null, ready = false, timer: any;
    const pending: any[] = [];
    let vol = 100;

    const run = (c: any) => {
      if (!ready) { pending.push(c); return; }
      if (c.t === 'load') { if (c.start) player.loadVideoById({ videoId: c.id, startSeconds: c.start }); else player.loadVideoById(c.id); player.setVolume(vol); }
      else if (c.t === 'play') player.playVideo();
      else if (c.t === 'pause') player.pauseVideo();
      else if (c.t === 'stop') player.stopVideo();
      else if (c.t === 'seek') player.seekTo(c.s, true);
      else if (c.t === 'vol') { vol = Math.round(c.v * 100); player.setVolume(vol); }
    };
    yt.send = run;

    const create = () => {
      player = new w.YT.Player('mujik-yt', {
        height: '100%', width: '100%', playerVars: { playsinline: 1, controls: 0, disablekb: 1, iv_load_policy: 3, rel: 0, fs: 0 },
        events: {
          onReady: () => { ready = true; pending.splice(0).forEach(run); },
          onStateChange: (e: any) => {
            const s = e.data; // 1 playing, 2 paused, 0 ended, 3 buffering
            if (s === 0) yt.onEvent({ ended: true, playing: false });
            if (s === 1 || s === 2) yt.onEvent({ playing: s === 1, start: s === 1, dur: player.getDuration(), pos: player.getCurrentTime() });
          },
          onError: (e: any) => yt.onEvent({ error: e.data, playing: false }),
        },
      });
      timer = setInterval(() => {
        if (ready && player.getPlayerState?.() === 1) yt.onEvent({ pos: player.getCurrentTime(), dur: player.getDuration() });
      }, 500);
    };

    if (w.YT?.Player) create();
    else {
      const prev = w.onYouTubeIframeAPIReady;
      w.onYouTubeIframeAPIReady = () => { prev?.(); create(); };
      if (!document.getElementById('yt-iframe-api')) {
        const s = document.createElement('script');
        s.id = 'yt-iframe-api'; s.src = 'https://www.youtube.com/iframe_api';
        document.head.appendChild(s);
      }
    }
    return () => { clearInterval(timer); player?.destroy?.(); yt.send = () => {}; };
  }, []);

  // The player is always on the page (YouTube requires at least 200x200); it is see-through until the video is asked for.
  // Only its style changes, so showing and hiding never interrupts the song.
  const open = useVideoOpen();
  const at = useVideoRect();
  const ready = useVideoReady();
  const badge = useVideoBadge();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const id = videoScroll.addListener(({ value }) => { if (box.current) box.current.style.transform = `translateY(${-value}px)`; });
    return () => videoScroll.removeListener(id);
  }, []);
  const placed = open && !!at, top = at?.clip ?? 0;
  const fill = { position: 'absolute', left: 0, right: 0 } as const;
  // the outer box cuts off what scrolls under the header, the middle one is the picture's place, the inner one holds YouTube's page
  return React.createElement('div', {
    style: placed
      ? { position: 'fixed', left: 0, right: 0, top, bottom: 0, zIndex: ready ? 50 : -1, opacity: ready ? 1 : 0.01, transition: ready ? 'opacity 0.3s' : 'none', pointerEvents: 'none', overflow: 'hidden' }
      : { position: 'fixed', right: 0, bottom: 0, width: 200, height: 200, opacity: 0.01, pointerEvents: 'none', zIndex: -1, overflow: 'hidden' },
  }, React.createElement('div', {
    ref: box,
    style: placed ? { position: 'absolute', left: at.x, top: at.y - top, width: at.w, height: at.h, borderRadius: isTV ? 0 : 24, overflow: 'hidden', background: '#000' } : { ...fill, top: 0, bottom: 0 },
  }, React.createElement('div', { style: { ...fill, top: placed ? -VIDEO_CROP : 0, bottom: placed ? -VIDEO_CROP : 0 } }, React.createElement('div', { id: 'mujik-yt' })),
  placed ? React.createElement('img', {
    src: badge || undefined, alt: '',
    style: { position: 'absolute', left: '50%', top: '50%', width: 76, height: 76, margin: '-38px 0 0 -38px', borderRadius: 38, objectFit: 'cover', visibility: badge ? 'visible' : 'hidden' },
  }) : null));
}
