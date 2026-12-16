import React, { useEffect, useRef } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useVideoOpen } from './video';
import { WebView as RNWebView } from 'react-native-webview';

import { yt } from './yt';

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
      if(s===0)post({ended:true,playing:false});
      else if(s===1||s===2)post({playing:s===1,dur:player.getDuration(),pos:player.getCurrentTime()});},
    onError:function(e){post({error:e.data,playing:false});}}});
  setInterval(function(){if(ready&&player.getPlayerState()===1)post({pos:player.getCurrentTime(),dur:player.getDuration()});},500);
}
var s=document.createElement('script');s.src='https://www.youtube.com/iframe_api';document.head.appendChild(s);
</script></body></html>`;

export function YouTubeHost() {
  const ref = useRef<any>(null);
  useEffect(() => {
    yt.send = (c) => ref.current?.injectJavaScript(`run(${JSON.stringify(c)});true;`);
    return () => { yt.send = () => {}; };
  }, []);
  // shown above the mini player when the video is asked for; otherwise see-through. Only the style changes, so the song carries on.
  const open = useVideoOpen();
  const { width } = useWindowDimensions();
  return (
    <View pointerEvents={open ? 'auto' : 'none'} style={open
      ? { position: 'absolute', left: 12, right: 12, bottom: 200, height: Math.max(200, Math.round(((width - 24) * 9) / 16)), borderRadius: 24, overflow: 'hidden', backgroundColor: '#000', elevation: 24 }
      : { position: 'absolute', width: 200, height: 200, bottom: 0, right: 0, opacity: 0.01 }}>
      <WebView
        ref={ref}
        source={{ html: HTML, baseUrl: ORIGIN }}
        originWhitelist={['*']}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        javaScriptEnabled
        onMessage={(e: any) => { try { yt.onEvent(JSON.parse(e.nativeEvent.data)); } catch {} }}
      />
    </View>
  );
}
