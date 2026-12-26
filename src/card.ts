/**
 * The picture of a song or of some of its lines, for sharing. It is drawn on a browser canvas: by the website itself, and on phones by
 * the page of the YouTube player (draw.ts), since the app must not have a second web view. That is why the program is kept as text.
 */

/** A background. `ink`: the colour of the words on it. */
export type Look = { name: string; from: string; to: string; ink: string; /** the song's cover, out of focus, takes the place of the colours */ cover?: boolean };
const DARK = '#1A0F14', LIGHT = '#F7F1FF';
export const LOOKS: Look[] = [
  { name: 'Cover', from: '#2B2142', to: '#15101E', ink: LIGHT, cover: true },
  { name: 'Night', from: '#3A2A66', to: '#15101E', ink: LIGHT },
  { name: 'Violet', from: '#7A3BFF', to: '#3A1A8A', ink: LIGHT },
  { name: 'Coral', from: '#FF8A6B', to: '#FF6B5B', ink: DARK },
  { name: 'Amber', from: '#FFC86B', to: '#FFA347', ink: DARK },
  { name: 'Mint', from: '#8CF0D8', to: '#4FCDB0', ink: DARK },
  { name: 'Pink', from: '#FFA3CB', to: '#FF7EB6', ink: DARK },
  { name: 'Paper', from: '#F7F1FF', to: '#E3D8F7', ink: DARK },
];
export type CardOf = {
  look: Look;
  /** for a story instead of a post */ tall: boolean;
  /** the first of these that can be had */ covers: string[];
  /** stand in for a cover that is not to be had */ tile: [string, string];
  title: string; artist: string;
  /** none: a picture of the song */ lines: string[];
  /** seconds: where the first line is sung, or where the song is. Without a length there is no wave. */ at?: number; length?: number;
  /** the address at the bottom */ site: string;
  /** the font of the app's headings */ face: string;
};
export const CARD_W = 1080, cardH = (tall: boolean) => (tall ? 1920 : 1350);

/** Defines mujikCard(o): Promise<canvas>. */
export const CARD = String.raw`
function mujikCard(o) {
  var W = 1080, H = o.tall ? 1920 : 1350, P = 88, TOP = o.tall ? 230 : P, END = H - TOP, ink = o.look.ink, light = ink === '#F7F1FF';
  var c = document.createElement('canvas'); c.width = W; c.height = H;
  var x = c.getContext('2d');
  var pics = window.mujikPics = window.mujikPics || {};
  function pic(u) {
    if (!u) return Promise.resolve(null);
    if (!pics[u]) pics[u] = new Promise(function (ok) {
      var i = new Image(), late = setTimeout(function () { delete pics[u]; ok(null); }, 4000);
      i.crossOrigin = 'anonymous';
      // for a cover it does not have, YouTube sends a small grey picture
      i.onload = function () { clearTimeout(late); ok(/ytimg/.test(u) && i.width <= 120 ? null : i); };
      i.onerror = function () { clearTimeout(late); delete pics[u]; ok(null); };
      i.src = u;
    });
    return pics[u];
  }
  function font(size, heavy) { return (heavy ? '800 ' : '600 ') + size + 'px ' + (heavy ? "'" + o.face + "', " : '') + "system-ui, -apple-system, 'Segoe UI', Roboto, 'Nirmala UI', 'Noto Sans Devanagari', sans-serif"; }
  function box(l, t, w, h, r) {
    x.beginPath(); x.moveTo(l + r, t); x.arcTo(l + w, t, l + w, t + h, r); x.arcTo(l + w, t + h, l, t + h, r); x.arcTo(l, t + h, l, t, r); x.arcTo(l, t, l + w, t, r); x.closePath();
  }
  function shade(a, b, l, t, w, h) { var g = x.createLinearGradient(l, t, l + w, t + h); g.addColorStop(0, a); g.addColorStop(1, b); return g; }
  function filling(i, l, t, w, h) {
    // YouTube puts black bars above and below the picture of a video
    var ih = /ytimg/.test(i.src || '') && Math.abs(i.width * 3 - i.height * 4) < 9 ? i.height * 0.745 : i.height;
    var s = Math.max(w / i.width, h / ih), sw = w / s, sh = h / s; x.drawImage(i, (i.width - sw) / 2, (i.height - sh) / 2, sw, sh, l, t, w, h);
  }
  function cut(s, w) {
    if (x.measureText(s).width <= w) return s;
    var a = Array.from(s); while (a.length && x.measureText(a.join('').trim() + '…').width > w) a.pop();
    return a.join('').trim() + '…';
  }
  function wrap(s, w) {
    var out = [], now = '';
    s.split(/\s+/).forEach(function (word) {
      if (x.measureText(now ? now + ' ' + word : word).width <= w) { now = now ? now + ' ' + word : word; return; }
      if (now) out.push(now);
      now = word;
      while (x.measureText(now).width > w && now.length > 1) { // one long word, or a language that has no spaces
        var a = Array.from(now), n = a.length; while (n > 1 && x.measureText(a.slice(0, n).join('')).width > w) n--;
        out.push(a.slice(0, n).join('')); now = a.slice(n).join('');
      }
    });
    if (now) out.push(now);
    return out;
  }
  /** The same number of rows, of about the same length: no word is left alone at the end. */
  function even(s, w) {
    var r = wrap(s, w), n = r.length;
    for (var tight = w * 0.96; n > 1 && tight > w * 0.45; tight -= w * 0.04) { var next = wrap(s, tight); if (next.length > n) break; r = next; }
    return r;
  }
  function clock(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  function cover(i, l, t, size, r) {
    x.save(); x.shadowColor = 'rgba(0,0,0,0.35)'; x.shadowBlur = size * 0.12; x.shadowOffsetY = size * 0.04; x.fillStyle = o.tile[1]; box(l, t, size, size, r); x.fill(); x.restore();
    x.save(); box(l, t, size, size, r); x.clip();
    if (i) filling(i, l, t, size, size);
    else {
      x.fillStyle = shade(o.tile[0], o.tile[1], l, t, size, size); x.fillRect(l, t, size, size);
      x.strokeStyle = 'rgba(255,255,255,0.1)'; x.lineWidth = size * 0.14; x.beginPath(); x.arc(l + size * 0.88, t + size * 0.12, size * 0.33, 0, 7); x.stroke();
      bars(l + size * 0.24, t + size / 2, size * 0.52, 'rgba(247,241,255,0.75)', 'rgba(247,241,255,0.45)', '#F7F1FF');
    }
    x.restore();
  }
  // the app's icon: a wave of sound, played up to the white line
  function bars(l, mid, w, played, rest, line) {
    var hs = [0.22, 0.5, 0.33, 0.74, 1, 0.63, 0.37, 0.19], g = w / (hs.length - 1);
    x.lineCap = 'round'; x.lineWidth = g * 0.52;
    hs.forEach(function (h, i) { x.strokeStyle = i < 4 ? played : i > 4 ? rest : line; x.beginPath(); x.moveTo(l + i * g, mid - h * w * 0.44); x.lineTo(l + i * g, mid + h * w * 0.44); x.stroke(); });
  }
  function first(list) { return list.length ? pic(list[0]).then(function (i) { return i || first(list.slice(1)); }) : Promise.resolve(null); }
  var enough = new Promise(function (ok) { setTimeout(function () { ok(null); }, 7000); });
  return Promise.all([Promise.race([first(o.covers), enough]), document.fonts && document.fonts.load ? document.fonts.load(font(40, true)).catch(function () {}) : null]).then(function (got) {
    var i = got[0], soft = light ? 'rgba(247,241,255,0.72)' : 'rgba(26,15,20,0.68)', faint = light ? 'rgba(247,241,255,0.3)' : 'rgba(26,15,20,0.26)';
    if (o.look.cover && i) {
      // made tiny and large again, a picture is out of focus (iPhones cannot blur on a canvas)
      var a = document.createElement('canvas'), b = document.createElement('canvas'); a.width = a.height = 14; b.width = b.height = 160;
      a.getContext('2d').imageSmoothingQuality = 'high'; a.getContext('2d').drawImage(i, 0, 0, 14, 14);
      var y = b.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(a, 0, 0, 160, 160);
      x.imageSmoothingQuality = 'high'; filling(b, -90, -90, W + 180, H + 180);
      x.fillStyle = 'rgba(21,16,30,0.42)'; x.fillRect(0, 0, W, H);
      var g = x.createLinearGradient(0, H * 0.35, 0, H); g.addColorStop(0, 'rgba(21,16,30,0)'); g.addColorStop(1, 'rgba(21,16,30,0.62)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    } else {
      x.fillStyle = shade(o.look.from, o.look.to, 0, 0, W * 0.6, H); x.fillRect(0, 0, W, H);
      x.strokeStyle = light ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.22)'; x.lineWidth = 150; x.beginPath(); x.arc(W * 0.93, H * 0.05, 330, 0, 7); x.stroke();
    }
    x.textBaseline = 'alphabetic';
    // the maker's mark
    var m = 68, my = END - m;
    x.fillStyle = shade('#3B2A63', '#1B1328', P, my, m, m); box(P, my, m, m, 19); x.fill();
    bars(P + m * 0.2, my + m / 2, m * 0.6, '#FF6B5B', '#8E7CC3', '#F7F1FF');
    x.fillStyle = ink; x.font = font(40, true); x.fillText('Mujik', P + m + 20, my + m / 2 + 14);
    x.fillStyle = soft; x.font = font(29); x.textAlign = 'right'; x.fillText(o.site, W - P, my + m / 2 + 10); x.textAlign = 'left';
    var floor = my - 60;
    if (o.length > 0) {
      var wy = my - 64 - 40 - 92, n = 57, gap = (W - 2 * P - 10) / (n - 1), at = Math.min(1, Math.max(0, (o.at || 0) / o.length)), k = Math.round(at * (n - 1)), seed = 7;
      Array.from(o.title + o.artist).forEach(function (s) { seed = (seed * 31 + s.codePointAt(0)) >>> 0; });
      x.lineCap = 'round';
      for (var j = 0; j < n; j++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        var tall = j === k, h = tall ? 92 : 12 + 62 * (0.25 + 0.75 * Math.abs(Math.sin(j * 0.37 + (seed % 7)))) * (0.35 + 0.65 * (seed / 4294967296)) * (0.45 + 0.55 * Math.sin(Math.PI * (j + 2) / (n + 3)));
        x.lineWidth = tall ? 10 : 8; x.strokeStyle = tall ? ink : j < k ? (light ? '#FF6B5B' : ink) : light ? 'rgba(183,156,255,0.6)' : faint;
        var px = P + 5 + j * gap; x.beginPath(); x.moveTo(px, wy + 46 - h / 2 + 5); x.lineTo(px, wy + 46 + h / 2 - 5); x.stroke();
      }
      x.fillStyle = soft; x.font = font(29); x.fillText(clock(o.at || 0), P, wy + 92 + 38); x.textAlign = 'right'; x.fillText(clock(o.length), W - P, wy + 92 + 38); x.textAlign = 'left';
      floor = wy - 56;
    }
    if (o.lines.length) {
      var s = 148, l = P + s + 34, w = W - P - l;
      cover(i, P, TOP, s, 34);
      x.fillStyle = ink; x.font = font(46, true); x.fillText(cut(o.title, w), l, TOP + 68);
      x.fillStyle = soft; x.font = font(34); x.fillText(cut(o.artist, w), l, TOP + 116);
      var from = TOP + s + 56, room = floor - from, high = /[\u0900-\u0dff\u0600-\u06ff]/.test(o.lines.join('')) ? 1.36 : 1.14, size = o.lines.join('').length < 13 ? 180 : 116, rows, all;
      for (;;) {
        x.font = font(size, true);
        rows = o.lines.map(function (t) { return wrap(t, W - 2 * P); });
        all = rows.reduce(function (sum, r) { return sum + r.length * size * high; }, 0) + (rows.length - 1) * size * 0.36;
        // short lines may be large, but a line in many pieces is hard to read
        if (size <= 34 || (all <= room && (size <= 60 || rows.every(function (r) { return r.length <= (size > 84 ? 2 : 3); })))) break;
        size -= 4;
      }
      rows = o.lines.map(function (t) { return even(t, W - 2 * P); });
      var ty = from + Math.max(0, (room - all) / 2) + size * (0.5 * high + 0.34);
      x.fillStyle = ink;
      rows.forEach(function (r) { r.forEach(function (t) { x.fillText(t, P, ty); ty += size * high; }); ty += size * 0.36; });
    } else {
      var big = 78, names; x.textAlign = 'center';
      for (;;) { x.font = font(big, true); names = even(o.title, W - 2 * P); if (names.length <= 2 || big <= 46) break; big -= 4; }
      names = names.slice(0, 3);
      var words = names.length * big * 1.12 + 62, size2 = Math.min(W - 2 * P, floor - TOP - words - 56), free = floor - TOP - words - 56 - size2, cy = TOP + free / 2;
      cover(i, (W - size2) / 2, cy, size2, 56);
      x.fillStyle = ink; x.font = font(big, true);
      var by = cy + size2 + 56 + big * 0.82; names.forEach(function (t) { x.fillText(t, W / 2, by); by += big * 1.12; });
      x.fillStyle = soft; x.font = font(40); x.fillText(cut(o.artist, W - 2 * P), W / 2, by - big * 1.12 + 62 + 4); x.textAlign = 'left';
    }
    return c;
  });
}`;
