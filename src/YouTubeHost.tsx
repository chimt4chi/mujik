import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Platform, TurboModuleRegistry, View } from 'react-native';
import { VIDEO_CROP, useVideoOpen, useVideoReady, useVideoRect, videoScroll } from './video';
import { WebView as RNWebView } from 'react-native-webview';

import { whenQuiet } from './quiet';
import { isTV } from './tv';
import { yt, type YTCommand } from './yt';

const WebView = RNWebView as any; // class-component typings don't line up with React 19 / RN 0.88 types

// YouTube refuses to play (an error shown in the player) unless the embedding page identifies itself. For an app's WebView it
// asks for https://<application id> as the page's address; claiming to be youtube.com is rejected.
const ORIGIN = 'https://com.chimt4chi.mujik';

const HTML = `<!DOCTYPE html><html><head><meta name="referrer" content="strict-origin-when-cross-origin"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body,iframe{width:100%!important;height:100%!important;overflow:hidden}</style></head>
<body style="margin:0;background:#000"><div id="p"></div><script>
var player,ready=false,pending=[],vol=100,want=false;
function post(o){window.ReactNativeWebView.postMessage(JSON.stringify(o));}
function run(c){
  if(!ready){pending.push(c);return;}
  if(c.t==='load'){want=true;if(c.start)player.loadVideoById({videoId:c.id,startSeconds:c.start});else player.loadVideoById(c.id);player.setVolume(vol);}
  else if(c.t==='play'){want=true;player.playVideo();}
  else if(c.t==='pause'){want=false;player.pauseVideo();}
  else if(c.t==='stop'){want=false;player.stopVideo();}
  else if(c.t==='seek')player.seekTo(c.s,true);
  else if(c.t==='vol'){vol=Math.round(c.v*100);player.setVolume(vol);}
}
function onYouTubeIframeAPIReady(){
  player=new YT.Player('p',{height:'200',width:'200',playerVars:{playsinline:1,controls:0,origin:'${ORIGIN}'},events:{
    onReady:function(){ready=true;pending.splice(0).forEach(run);},
    onStateChange:function(e){var s=e.data;
      if(s===1)try{player.setOption('captions','track',{});}catch(x){}
      if(s===0)post({ended:true,playing:false});
      if(s===3)post({wait:true});
      if(s===1||s===2)post({playing:s===1,start:s===1,dur:player.getDuration(),pos:player.getCurrentTime()});},
    onError:function(e){post({error:e.data,playing:false});}}});
  setInterval(function(){if(ready&&player.getPlayerState()===1)post({pos:player.getCurrentTime(),dur:player.getDuration()});},500);
}
function api(){var s=document.createElement('script');s.src='https://www.youtube.com/iframe_api';s.onerror=function(){s.remove();setTimeout(api,3000);};document.head.appendChild(s);}
api();post({page:true});
</script></body></html>`;

/**
 * React Native holds back everything sent to a view while the app is hidden, so with the phone locked "load the next song", play
 * and pause only arrived once the app was opened again. The patched web view (patches/react-native-webview) takes scripts through
 * its module instead, which always runs. APKs built before that lack it and keep the ordinary way. So do iPhones: their module lists
 * the method as well, but nothing stands behind it, and calling it fails.
 */
const direct = Platform.OS === 'android' ? TurboModuleRegistry.get<any>('RNCWebViewModule') : null;

const scrolled = Animated.multiply(videoScroll, -1);

export function YouTubeHost() {
  const ref = useRef<any>(null);
  const [page, setPage] = useState(0);
  // Commands sent before the page has loaded would be lost, and the picked song would never start: they wait here.
  const loaded = useRef(false), waiting = useRef<YTCommand[]>([]);
  // YouTube's page is the heaviest thing there is. A TV opens it once the rest is on screen, or when a song is picked before that.
  const [here, setHere] = useState(!isTV);
  useEffect(() => (here ? undefined : whenQuiet(() => setHere(true), 8000)), [here]);
  const renew = useCallback(() => { loaded.current = false; waiting.current = []; setPage((n) => n + 1); }, []);
  useEffect(() => {
    yt.reset = renew;
    yt.run = (js) => {
      if (!loaded.current) return false;
      if (typeof direct?.runScript === 'function') direct.runScript(js); else ref.current?.injectJavaScript(js);
      return true;
    };
    yt.send = (c) => { if (c.t === 'load') setHere(true); if (!yt.run(`run(${JSON.stringify(c)});true;`)) waiting.current.push(c); };
    return () => { yt.send = () => {}; yt.reset = () => {}; yt.run = () => false; };
  }, [renew]);
  // Shown in the player when the video is asked for; otherwise see-through. Only styles change, so the song carries on.
  const open = useVideoOpen();
  const at = useVideoRect();
  const ready = useVideoReady();
  const placed = open && !!at, top = at?.clip ?? 0;
  // the outer box cuts off what scrolls under the header, the middle one is the picture's place, the inner one holds YouTube's page
  return (
    <View pointerEvents="none" style={placed
      ? { position: 'absolute', left: 0, right: 0, top, bottom: 0, overflow: 'hidden', opacity: ready ? 1 : 0.01,
          // Android compares these with the player page's own (20 in src/player.tsx), although that sits deeper in the tree: lower, and the page covers the video
          zIndex: ready ? 30 : -1, elevation: ready ? 30 : 0 }
      : { position: 'absolute', width: 200, height: 200, bottom: 0, right: 0, opacity: 0.01, zIndex: -1 }}>
      <Animated.View style={placed
        ? { position: 'absolute', left: at.x, top: at.y - top, width: at.w, height: at.h, borderRadius: isTV ? 0 : 24, overflow: 'hidden', backgroundColor: '#000', transform: [{ translateY: scrolled }] }
        : { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, transform: [{ translateY: 0 }] }}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: placed ? -VIDEO_CROP : 0, bottom: placed ? -VIDEO_CROP : 0 }}>
      {here && <WebView
        key={page}
        ref={ref}
        source={{ html: HTML, baseUrl: ORIGIN }}
        originWhitelist={['*']}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        javaScriptEnabled
        onMessage={(e: any) => {
          try {
            const m = JSON.parse(e.nativeEvent.data);
            if (m.card) { yt.onCard(m); return; }
            if (!m.page) { yt.onEvent(m); return; }
            loaded.current = true;
            waiting.current.splice(0).forEach((c) => yt.send(c));
          } catch {}
        }}
        // Android shut the page down, usually to free memory. It never comes back by itself.
        onRenderProcessGone={() => { renew(); yt.onEvent({ gone: true }); }}
      />}
      </View>
      </Animated.View>
    </View>
  );
}
