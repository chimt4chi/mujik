/** The owner's dashboard, one page without a build step. Names, titles and reports come from strangers: they are only ever set as text. */
const HTML = String.raw`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#15101E"><meta name="robots" content="noindex"><title>Mujik dashboard</title><link rel="icon" href="/icon-192.png">
<style nonce="NONCE">
@font-face{font-family:Bricolage;src:url(/fonts/bricolage-800.ttf);font-weight:800;font-display:swap}
:root{--bg:#15101E;--panel:#1F1830;--row:#2B2142;--line:#3A2E57;--text:#F7F1FF;--dim:#B3A8CC;--coral:#FF6B5B;--mint:#5CE0C0;--amber:#FFB547;--load:#9A7BEA;color-scheme:dark}
*{box-sizing:border-box}[hidden]{display:none!important}
body{margin:0;background:var(--bg);color:var(--text);font:500 15px/1.45 "DM Sans",system-ui,-apple-system,"Segoe UI",sans-serif}
h1,h2,.n{font-family:Bricolage,system-ui,sans-serif;font-weight:800;letter-spacing:-.02em;margin:0}
h1{font-size:24px}h2{font-size:21px}p{margin:0}
button,input,textarea,select{font:inherit;color:inherit}
button{border:0;cursor:pointer;border-radius:12px;padding:9px 14px;min-height:40px;background:var(--row);font-weight:700;white-space:nowrap}
button:hover{background:var(--line)}button.go{background:var(--coral);color:#1A0F14}button.go:hover{background:#ff8274}button.bad{color:#FF9C90}button:disabled{opacity:.5;cursor:default}
:focus-visible{outline:2px solid var(--amber);outline-offset:2px}
input:not([type=checkbox]),textarea{width:100%;background:var(--bg);border:1px solid var(--line);border-radius:12px;padding:10px 12px;min-height:44px}
.wrap{max-width:1180px;margin:0 auto;padding:22px 20px 60px}
header{display:flex;align-items:center;gap:12px;flex-wrap:wrap}header img{width:40px;height:40px;border-radius:12px}header h1{flex:1;min-width:150px}
.tiles{display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin:22px 0}
.tile{background:var(--panel);border-radius:20px;padding:16px 18px;min-width:0}.tile .n{font-size:34px;line-height:1.1}.dim{color:var(--dim)}.small{font-size:13px}
nav{display:flex;gap:6px;overflow-x:auto;margin:0 -20px 18px;padding:3px 20px;scrollbar-width:none}
nav button{background:none;color:var(--dim)}nav button[aria-selected=true]{background:var(--row);color:var(--text)}
.bar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px}.bar h2{flex:1}.bar input{width:260px}
.list{display:grid;gap:8px}.item{display:flex;align-items:center;gap:14px;background:var(--panel);border-radius:18px;padding:12px 14px;min-width:0}
.grow{flex:1;min-width:0}.cut{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}b{font-weight:700}
.art{width:56px;height:56px;border-radius:12px;object-fit:cover;background:var(--row);flex:none}
.who{width:230px;min-width:0;flex:none}.acts{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.track{height:4px;border-radius:2px;background:var(--line);margin-top:8px;overflow:hidden}.track i{display:block;height:100%;width:0;background:var(--coral)}
.tag{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:700;color:var(--dim);white-space:nowrap}.tag::before{content:"";width:8px;height:8px;border-radius:50%;border:2px solid currentColor}
.item>.tag{min-width:112px}.cuts{width:92px;flex:none}.tag.on{color:var(--mint)}.tag.on::before{background:currentColor}.tag.warn{color:var(--amber)}
.empty{background:var(--panel);border-radius:18px;padding:34px 20px;text-align:center;color:var(--dim)}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,430px),1fr));gap:14px;align-items:start}.card{background:var(--panel);border-radius:20px;padding:20px;display:grid;gap:14px}
.set{display:flex;align-items:center;gap:16px}.set>div{flex:1;min-width:0}.set input[type=number]{width:100px;flex:none}
input[type=checkbox]{appearance:none;width:48px;height:28px;margin:0;border-radius:14px;background:var(--line);position:relative;cursor:pointer;flex:none;transition:background .15s}
input[type=checkbox]::after{content:"";position:absolute;left:3px;top:3px;width:22px;height:22px;border-radius:50%;background:var(--text);transition:transform .15s}
input[type=checkbox]:checked{background:var(--mint)}input[type=checkbox]:checked::after{transform:translateX(20px);background:#15101E}
pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:300px;overflow:auto;background:var(--bg);border-radius:12px;padding:12px;font-size:12px;margin:8px 0 0}
.words{white-space:pre-wrap;overflow-wrap:anywhere}summary{cursor:pointer;color:var(--dim)}
dialog{background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:24px;padding:24px;width:min(440px,calc(100vw - 32px))}dialog::backdrop{background:rgba(8,5,14,.72)}
dialog form{display:grid;gap:14px}dialog label:not(.set){display:grid;gap:6px}dialog .acts{margin-top:4px}
.code{width:232px;height:232px;margin:0 auto;background:#fff;border-radius:16px;padding:14px;display:block}
#say{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:var(--text);color:#15101E;padding:11px 18px;border-radius:14px;font-weight:700;max-width:calc(100vw - 32px)}
#door{min-height:100vh;display:grid;place-items:center;padding:20px}#door .card{max-width:440px;text-align:center;justify-items:center;padding:34px}#enter{display:grid;gap:12px;width:100%}.bad{color:#FF9C90}#door img{width:64px;border-radius:18px}
.facts{display:grid;grid-template-columns:repeat(5,1fr);gap:16px;margin:0}.facts dt{color:var(--dim);font-size:13px}.facts dd{margin:0;font-size:22px;font-weight:700}
.chart{position:relative;display:flex;height:150px;margin:14px 46px 0 0;border-bottom:1px solid var(--dim)}.rule{position:absolute;left:0;right:0;border-top:1px solid var(--line);pointer-events:none}.rule span{position:absolute;left:calc(100% + 8px);top:-9px;font-size:12px;color:var(--dim)}
.slot{position:relative;flex:1;display:flex;align-items:flex-end;padding:0 1px}.slot i{display:block;width:100%;max-width:24px;margin:0 auto;border-radius:4px 4px 0 0;background:var(--load)}.slot.at{background:var(--row)}
.times{display:flex;justify-content:space-between;margin:-8px 46px 0 0;font-size:12px;color:var(--dim)}
.scroll{overflow-x:auto}table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th{font-size:13px;color:var(--dim);font-weight:500}th,td{text-align:right;padding:9px 0 9px 18px;border-bottom:1px solid var(--line);white-space:nowrap}th:first-child,td:first-child{text-align:left;padding-left:0}tr:last-child td{border:0}td .track i{background:var(--load)}
code{background:var(--bg);padding:3px 8px;border-radius:8px}
@media(max-width:820px){.tiles{grid-template-columns:repeat(6,1fr);gap:8px;margin:16px 0}.tile{grid-column:span 2;padding:12px 14px}.tile:nth-child(-n+2){grid-column:span 3}.tile .n{font-size:26px}.tile .n+*{display:none}.item{flex-wrap:wrap}.item .grow{flex:1 1 180px}.who{width:100%}.acts{justify-content:flex-start}.bar input{width:100%}.facts{grid-template-columns:repeat(2,1fr)}}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
</style></head><body>
<main id="door" hidden><div class="card"><img src="/icon-192.png" alt=""><h1>Mujik dashboard</h1><p id="why" class="dim"></p><form id="enter"><input type="text" name="username" value="mujik-admin" autocomplete="username" hidden><input id="key" type="password" autocomplete="current-password" aria-label="Admin password" placeholder="Admin password" maxlength="200" required><button class="go">Open</button><p id="wrong" class="bad" role="alert"></p></form></div></main>
<div class="wrap" id="app" hidden>
<header><img src="/icon-192.png" alt=""><h1>Dashboard</h1><span id="fresh" class="tag" role="status">Loading</span><button id="phone">Open on another device</button><button id="leave">Sign out</button></header>
<section class="tiles" id="tiles" aria-label="Numbers"></section>
<nav role="tablist" id="tabs"></nav>
<section id="view" role="tabpanel"></section></div>
<dialog id="box" aria-labelledby="boxt"></dialog><div id="say" role="status" hidden></div>
<script nonce="NONCE">
(function () {
'use strict';
var $ = function (id) { return document.getElementById(id); };
function el(tag, props, kids) {
  var e = document.createElement(tag); props = props || {};
  Object.keys(props).forEach(function (k) { var v = props[k]; if (v === undefined || v === null) return;
    if (k === 'on') e.addEventListener(tag === 'input' ? 'change' : 'click', v); else if (k in e && k !== 'role') e[k] = v; else e.setAttribute(k, v); });
  [].concat(kids === undefined ? [] : kids).forEach(function (c) { if (c !== null && c !== undefined && c !== false) e.append(c); });
  return e;
}
var div = function (c, kids) { return el('div', { className: c }, kids); }, say = function (t) { $('say').textContent = t; $('say').hidden = false; clearTimeout(say.t); say.t = setTimeout(function () { $('say').hidden = true; }, 4000); };
var many = function (n, one, more) { return n + ' ' + (n === 1 ? one : more || one + 's'); };
function ago(at) { if (!at) return 'never'; var m = Math.round((Date.now() - at) / 60000);
  return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? many(Math.round(m / 60), 'hour') + ' ago' : m < 43200 ? many(Math.round(m / 1440), 'day') + ' ago' : new Date(at).toLocaleDateString(); }
var clock = function (s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

function shut(why) { $('app').hidden = true; $('door').hidden = false; if ($('box').open) $('box').close(); $('why').textContent = ''; clearTimeout(timer);
  $('why').textContent = why || 'Only the owner can open this page.'; $('key').value = ''; $('wrong').textContent = ''; $('key').focus(); }
$('enter').addEventListener('submit', async function (e) {
  e.preventDefault(); var go = $('enter').querySelector('button'); go.disabled = true; $('wrong').textContent = '';
  try { await ask('enter', { password: $('key').value }); $('key').value = ''; tabs(); show(); } catch (x) { $('wrong').textContent = x.message; $('key').select(); }
  go.disabled = false;
});
function choose(first) { ask4({ title: first ? 'Choose your admin password' : 'Change the admin password', text: 'With it you can open this dashboard on any device. Use at least 10 characters, and not a password you use elsewhere. Other browsers are signed out.', button: 'Save password', done: 'Admin password saved',
  fields: [['password', 'Admin password', 'password', '', { minLength: 10, maxLength: 200, required: true, autocomplete: 'new-password' }], ['again', 'Once more', 'password', '', { maxLength: 200, required: true, autocomplete: 'new-password' }]],
  act: function (v) { if (v.password !== v.again) throw new Error('The two are not the same.'); return ask('secret', { password: v.password }); } }); }
async function ask(what, body) {
  var r;
  try { r = await fetch('/api/admin/' + what, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Mujik-Admin': '1' }, body: JSON.stringify(body) }); }
  catch (e) { throw new Error('No connection to the server.'); }
  var d = await r.json().catch(function () { return {}; });
  if (r.status === 401) { shut(); var x = new Error('Signed out'); x.out = true; throw x; }
  if (!r.ok) throw new Error(d.error || 'Something went wrong. Try again.');
  return d;
}
var oops = function (e) { if (!e.out) say(e.message); };

/** A window with a question. fields: [name, label, type, value, more]; act gets what was filled in. */
function ask4(o) {
  var box = $('box'), inputs = {}, err = el('p', { className: 'bad', role: 'alert' }), go = el('button', { type: 'submit', className: 'go', textContent: o.button });
  var form = el('form', { method: 'dialog' }, [el('h2', { id: 'boxt', textContent: o.title }), o.text ? el('p', { className: 'dim', textContent: o.text }) : null]);
  (o.fields || []).forEach(function (f) {
    var i = inputs[f[0]] = el('input', Object.assign({ type: f[2] }, f[2] === 'checkbox' ? { checked: f[3] } : { value: f[3] || '', autocomplete: 'off' }, f[4] || {}));
    form.append(f[2] === 'checkbox' ? el('label', { className: 'set' }, [div('', f[1]), i]) : el('label', {}, [f[1], i]));
  });
  form.append(err, div('acts', [el('button', { type: 'button', textContent: 'Cancel', on: function () { box.close(); } }), go]));
  form.addEventListener('submit', async function (e) {
    e.preventDefault(); go.disabled = true; err.textContent = '';
    var v = {}; Object.keys(inputs).forEach(function (k) { v[k] = inputs[k].type === 'checkbox' ? inputs[k].checked : inputs[k].value; });
    try { await o.act(v); box.close(); if (o.done) say(o.done); show(); } catch (x) { err.textContent = x.message; go.disabled = false; }
  });
  box.replaceChildren(form); box.showModal();
}

/* ---------- The parts ---------- */
var tab = 'live', live = null, got = 0, timer = 0, turn = 0, find = '';
var TABS = [['live', 'Live'], ['people', 'People'], ['load', 'Server load'], ['settings', 'Settings'], ['reports', 'Bug reports'], ['downloads', 'Downloads']];
function tabs() { $('tabs').replaceChildren.apply($('tabs'), TABS.map(function (t) {
  return el('button', { role: 'tab', 'aria-selected': String(tab === t[0]), textContent: t[1], on: function () { tab = t[0]; spot = {}; tabs(); $('view').replaceChildren(div('empty', 'Loading…')); show(); } }); })); }
function tiles() {
  var d = live.devices, n = live.numbers, who = new Set(d.map(function (x) { return x.user; })).size, on = d.filter(function (x) { return x.playing; }).length;
  $('tiles').replaceChildren.apply($('tiles'), [['Connected now', who, many(d.length, 'device') + ', ' + n.today + ' in 24 hours'], ['Playing now', on, on === 1 ? 'device' : 'devices'], ['Accounts', n.users, n.fresh + ' new this week'], ['Downloads', n.downloads, 'of the apps'], ['Open bug reports', n.reports, n.reports ? 'waiting for you' : 'all clear']]
    .map(function (t) { return div('tile', [div('dim small', t[0]), div('n', t[1].toLocaleString()), div('dim small', t[2])]); }));
}
var place = function (d) { var p = d.pos + (d.playing && !d.busy ? (d.age + Date.now() - got) / 1000 : 0); return d.dur ? Math.min(p, d.dur) : p; };
function art(url) { var ok = /^https:\/\//.test(url); return ok ? el('img', { className: 'art', src: url, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' }) : div('art'); }
/* Cutting off holds for every device of the listener until it is lifted: the server pauses whatever they start. */
var spot = {}, keyOf = function (d) { return d.user + ' ' + d.id; };
var stop = function (id, what, done) { return function (e) { var b = e.currentTarget; b.disabled = true; ask('person', { id: id, do: what }).then(function () { say(done); return show(); }).catch(function (x) { b.disabled = false; oops(x); }); }; };
var begin = function (d) { return function (e) { var b = e.currentTarget; b.disabled = true; ask('start', { user: d.user, device: d.id }).then(function (r) { say(r.started ? (d.title ? 'Starting on ' + d.name + '. It can take a few seconds.' : d.account + ' can play again') : d.account + ' can play again, but ' + d.name + ' has gone'); return show(); }).catch(function (x) { b.disabled = false; oops(x); }); }; };
function everyone() {
  return live.streams ? el('button', { className: 'bad', textContent: 'Cut everyone off', on: function () {
    ask4({ title: 'Cut everyone off?', text: 'Music stops on every connected device, and nobody can play anything until you allow it again. Older versions of the app are signed out.', button: 'Cut everyone off', done: 'Everyone is cut off', act: function () { return ask('settings', { streams: false }); } }); } })
    : el('button', { className: 'go', textContent: 'Let everyone play', on: function (e) { var b = e.currentTarget; b.disabled = true; ask('settings', { streams: true }).then(function () { say('Everyone can play again'); return show(); }).catch(function (x) { b.disabled = false; oops(x); }); } });
}
function drawLive() {
  var held = document.activeElement && document.activeElement.getAttribute('data-cut');
  // a row stays where it was: another one's button must not slip under the finger
  var list = live.devices.slice().sort(function (a, b) { var x = spot[keyOf(a)], y = spot[keyOf(b)]; if (x !== undefined || y !== undefined) return (x === undefined ? 1e9 : x) - (y === undefined ? 1e9 : y); return (b.playing - a.playing) || (!!b.title - !!a.title) || (String(a.account) < String(b.account) ? -1 : 1); });
  spot = {}; list.forEach(function (d, i) { spot[keyOf(d)] = i; });
  $('view').replaceChildren(div('bar', [el('h2', { textContent: 'Who’s connected' }), live.streams ? null : el('span', { className: 'tag warn', textContent: 'Everyone is cut off' }), everyone()]), list.length ? div('list', list.map(function (d) {
    var off = d.cut || !live.streams, loud = d.playing || d.busy;
    var bar = el('i'), time = el('span'), row = div('item', [art(d.art),
      div('grow', [div('cut', el('b', { textContent: d.title || 'Nothing playing' })), d.title ? div('cut dim small', [d.artist, d.dur ? ' · ' : '', time]) : null, d.title && d.dur ? div('track', bar) : null]),
      div('who', [div('cut', el('b', { textContent: d.account })), div('cut dim small', d.name)]),
      el('span', { className: 'tag' + (off ? ' warn' : d.playing ? ' on' : ''), textContent: off ? (loud ? 'Cutting off…' : 'Cut off') : d.busy ? 'Loading' : d.playing ? (d.video ? 'Playing video' : 'Playing') : d.title ? 'Paused' : 'Open' }),
      div('acts cuts', !live.streams ? null : el('button', { className: d.cut ? '' : 'bad', textContent: d.cut ? 'Start' : 'Cut off', 'aria-label': (d.cut ? 'Start the music of ' + d.account : 'Cut off ' + d.account) + ' (' + d.name + ')', 'data-cut': keyOf(d), on: d.cut ? begin(d) : stop(d.user, 'cut', d.account + ' is cut off. If they vanish from this list, lift it under People.') }))]);
    row.tick = function () { var p = place(d); time.textContent = d.dur ? clock(p) + ' / ' + clock(d.dur) : ''; bar.style.width = d.dur ? 100 * p / d.dur + '%' : '0'; }; row.tick(); return row;
  })) : div('empty', 'Nobody has Mujik open right now.'));
  if (held) document.querySelectorAll('[data-cut]').forEach(function (b) { if (b.getAttribute('data-cut') === held) b.focus(); });
}
setInterval(function () { if (tab === 'live') document.querySelectorAll('.item').forEach(function (r) { if (r.tick) r.tick(); }); }, 1000);

function drawPeople(d) {
  var list = div('list'), field = el('input', { type: 'search', placeholder: 'Find an account', 'aria-label': 'Find an account', value: find });
  function person(p) {
    var deed = function (what, title, text, button, done) { return function () { ask4({ title: title, text: text, button: button, done: done, act: function () { return ask('person', { id: p.id, do: what }); } }); }; };
    return div('item', [div('grow', [div('cut', el('b', { textContent: p.account })), div('dim small', 'Joined ' + new Date(p.joined).toLocaleDateString() + ' · ' + many(p.signins, 'sign-in') + (p.own ? ' · own password' : ''))]),
      el('span', { className: 'tag' + (p.blocked || p.cut ? ' warn' : p.online ? ' on' : ''), textContent: p.blocked ? 'Blocked' : p.cut ? 'Cut off' : p.online ? 'Connected' : p.seen ? 'Seen ' + ago(p.seen) : 'Not seen yet' }),
      div('acts', [
        p.blocked ? null : el('button', { className: p.cut ? '' : 'bad', textContent: p.cut ? 'Let play' : 'Cut off', on: p.cut ? stop(p.id, 'uncut', p.account + ' can play again') : stop(p.id, 'cut', p.account + ' is cut off') }),
        el('button', { textContent: 'Password', on: function () { ask4({ title: 'A password for ' + p.account, text: 'Only this account gets it. It is signed out everywhere and needs the new password to come back.', button: 'Set password', done: 'Password set', fields: [['password', 'New password', 'text', '', { minLength: 6, maxLength: 200, required: true }]], act: function (v) { return ask('person', { id: p.id, do: 'password', password: v.password }); } }); } }),
        p.own ? el('button', { textContent: 'Use shared password', on: deed('shared', 'Back to the shared password?', p.account + ' is signed out and can come back with the shared password.', 'Use shared password', 'Changed') }) : null,
        p.blocked ? null : el('button', { textContent: 'Sign out', disabled: !p.signins, on: deed('signout', 'Sign out ' + p.account + '?', 'On every device, within a few seconds. They can sign in again.', 'Sign out', 'Signed out') }),
        p.blocked ? el('button', { textContent: 'Unblock', on: deed('unblock', 'Unblock ' + p.account + '?', 'They can sign in again. Their playlists and liked songs are still there.', 'Unblock', 'Unblocked') })
          : el('button', { className: 'bad', textContent: 'Block', on: deed('block', 'Block ' + p.account + '?', 'They are signed out everywhere and can’t sign in to this account. Their playlists are kept, and you can unblock them. To stop them making another account, also turn off new accounts in Settings.', 'Block', 'Blocked') }),
        el('button', { className: 'bad', textContent: 'Delete', on: deed('delete', 'Delete ' + p.account + ' for good?', 'Their playlists, liked songs, history and bug reports are erased. This can’t be undone. They could sign up again; block them instead to keep them out.', 'Delete for good', 'Deleted') })])]);
  }
  function fill() { find = field.value; var q = find.trim().toLowerCase(), hit = d.people.filter(function (p) { return String(p.account).toLowerCase().includes(q); });
    list.replaceChildren.apply(list, hit.length ? hit.slice(0, 200).map(person).concat(hit.length > 200 ? [div('empty', 'Showing 200 of ' + hit.length + '. Search to find the others.')] : []) : [div('empty', d.people.length ? 'No account matches.' : 'No accounts yet.')]); }
  field.addEventListener('input', fill); fill();
  $('view').replaceChildren(div('bar', [el('h2', { textContent: many(d.people.length, 'account') }), field, el('button', { textContent: 'Sign everybody out', on: function () {
    ask4({ title: 'Sign everybody out?', text: 'Every listener on every device has to sign in again, you too. This dashboard stays open.', button: 'Sign everybody out', done: 'Everybody is signed out', act: function () { return ask('signout', {}); } }); } })]), list);
}

function drawSettings(d) {
  var s = d.settings;
  var save = function (change, input, old) { return ask('settings', change).then(function (r) { Object.assign(s, r.settings); say('Saved'); }).catch(function (e) { if (input.type === 'checkbox') input.checked = old; else input.value = old; oops(e); }); };
  var toggle = function (key, title, text) { var i = el('input', { type: 'checkbox', role: 'switch', checked: s[key], 'aria-label': title, on: function () { var c = {}; c[key] = i.checked; save(c, i, !i.checked); } }); return el('label', { className: 'set' }, [div('', [el('b', { textContent: title }), div('dim small', text)]), i]); };
  var number = function (key, title, text, min, max) { var i = el('input', { type: 'number', min: min, max: max, value: s[key], 'aria-label': title, on: function () { var c = {}; c[key] = Number(i.value); save(c, i, s[key]); } }); return el('label', { className: 'set' }, [div('', [el('b', { textContent: title }), div('dim small', text)]), i]); };
  var note = el('input', { type: 'text', value: s.note, placeholder: s.autoNote, maxLength: 160, 'aria-label': 'Line on the sign-in page', on: function () { save({ note: note.value }, note, s.note); } });
  $('view').replaceChildren(div('cards', [
    div('card', [el('h2', { textContent: 'Signing in' }),
      div('set', [div('', [el('b', { textContent: 'Shared password' }), div('dim small', s.changed ? 'Changed ' + ago(s.passwordAt) + '. It is stored scrambled, so it can’t be shown.' : 'Still the original one, which anybody can look up.')]), el('button', { className: 'go', textContent: 'Change', on: function () {
        ask4({ title: 'Change the shared password', text: 'New accounts start with it. Mujik doesn’t tell anybody: you have to pass it on.', button: 'Change password', done: 'Password changed', fields: [['password', 'New password', 'text', '', { minLength: 6, maxLength: 200, required: true }], ['everyone', 'Also for accounts that use the shared password now', 'checkbox', true], ['signOut', 'Sign everybody out now', 'checkbox', false]], act: function (v) { return ask('password', v); } }); } })]),
      toggle('signups', 'New accounts', 'Off: only people who have an account can sign in.'),
      number('days', 'Days a sign-in lasts', 'For sign-ins from now on. 1 to 365.', 1, 365),
      el('div', {}, [el('b', { textContent: 'Line on the sign-in page' }), div('dim small', 'Leave it empty for the usual one.'), el('br'), note])]),
    div('card', [el('h2', { textContent: 'Features' }),
      toggle('updates', 'Silent updates', 'Off: phones and TVs keep the version they have. The website still updates.'),
      toggle('lyricsAi', 'Lyrics translation', 'Off: no new translations, and the words that stand out are chosen by the app alone.'),
      toggle('voice', 'Voice assistant', 'Off: the voice screen loses the assistant and humming. Takes up to 5 minutes.'),
      number('voiceEach', 'Voice questions a day', 'For each listener. 0 to 5000.', 0, 5000),
      number('humEach', 'Hummed songs a day', 'For each listener. 0 to 600.', 0, 600)]),
    div('card', [el('h2', { textContent: 'Who can open this dashboard' }), el('p', { className: 'dim small', textContent: 'Each browser stays signed in for 30 days.' }), div('set', [div('', [el('b', { textContent: 'Admin password' }), div('dim small', d.secret ? 'Opens this dashboard on any device.' : 'Not chosen yet.')]), el('button', { className: d.secret ? '' : 'go', textContent: d.secret ? 'Change' : 'Choose', on: function () { choose(!d.secret); } })])].concat(d.browsers.map(function (b) {
      return div('set', [div('', [el('b', { textContent: b.name + (b.me ? ' (this one)' : '') }), div('dim small', 'Since ' + ago(b.at))]), b.me ? null : el('button', { className: 'bad', textContent: 'Remove', on: function () { ask('end', { id: b.id }).then(function () { say('Removed'); show(); }).catch(oops); } })]); })))]));
}

function drawReports(d) {
  var open = d.reports.filter(function (r) { return r.status === 'open'; }), rest = d.reports.filter(function (r) { return r.status !== 'open'; });
  var one = function (r) {
    var set = function (status) { return function () { ask('reports', { id: r.id, status: status }).then(function () { say('Saved'); show(); }).catch(oops); }; };
    return div('item', [div('grow', [el('div', { className: 'words' }, el('b', { textContent: r.text })), div('dim small', (r.kind === 'crash' ? 'Crash' : r.area || 'Report') + ' · ' + (r.times > 1 ? r.times + ' times · ' : '') + ago(r.seen_at) + ' · version ' + (r.version || '?') + ' · ' + r.platform),
      r.log ? el('details', {}, [el('summary', { textContent: 'Log' }), el('pre', { textContent: r.log })]) : null]),
      div('acts', r.status === 'open' ? [el('button', { textContent: 'Fixed', on: function () { ask4({ title: 'Mark as fixed', text: 'The listener sees “Fixed in” with this version.', button: 'Mark as fixed', done: 'Marked as fixed', fields: [['version', 'Version with the fix', 'text', '', { required: true, maxLength: 20, placeholder: '1.1.86' }]], act: function (v) { return ask('reports', { id: r.id, status: 'fixed', version: v.version }); } }); } }), el('button', { textContent: 'Dismiss', on: set('dismissed') })]
        : [el('span', { className: 'tag', textContent: r.status === 'fixed' ? 'Fixed' + (r.fixed_in ? ' in ' + r.fixed_in : '') : 'Dismissed' }), el('button', { textContent: 'Reopen', on: set('open') })])]); };
  $('view').replaceChildren(div('bar', el('h2', { textContent: many(open.length, 'open report') })), open.length ? div('list', open.map(one)) : div('empty', 'No open bug reports.'), rest.length ? el('details', {}, [el('summary', { textContent: many(rest.length, 'closed report') }), el('br'), div('list', rest.map(one))]) : '');
}
function drawDownloads(d) {
  var NAMES = { android: 'Android', tv: 'Android TV', iphone: 'iPhone', windows: 'Windows', deb: 'Linux (.deb)', linux: 'Linux (AppImage)' }, name = function (a) { return NAMES[a] || a; };
  $('view').replaceChildren(div('bar', el('h2', { textContent: d.downloaders + ' of ' + many(d.users, 'account') + ' downloaded an app' })),
    d.apps.length ? div('list', [div('item', [div('grow dim', d.apps.map(function (a) { return name(a.app) + ' ' + a.times; }).join(' · '))])].concat(d.accounts.map(function (a) {
      return div('item', [div('grow', [div('cut', el('b', { textContent: a.account })), div('cut dim small', a.device)]), el('span', { textContent: name(a.app) + (a.version ? ' ' + a.version : '') + (a.times > 1 ? ', ' + a.times + ' times' : '') }), el('span', { className: 'dim small', textContent: ago(a.last) })]); }))) : div('empty', 'No downloads yet.'));
}
/* Five-minute buckets become a bar for every half hour, up to now; quiet times are zero. */
var HALF = 1800000, slotAt = null, tableOpen = false;
var AREAS = { sync: 'Keeping devices in step', account: 'Sign-ins, playlists and history', search: 'Search', play: 'Finding and playing songs', lyrics: 'Lyrics', voice: 'Voice', alexa: 'Alexa', updates: 'App updates', browse: 'Artists, albums and suggestions', other: 'Everything else' };
var hm = function (at) { return new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
var mean = function (x) { return x.requests ? Math.round(x.ms / x.requests).toLocaleString() + ' ms' : '–'; };
var top = function (x) { return x.requests ? x.max.toLocaleString() + ' ms' : '–'; };
function table(heads, rows) { return div('scroll', el('table', {}, [el('thead', {}, el('tr', {}, heads.map(function (h) { return el('th', { scope: 'col', textContent: h }); }))), el('tbody', {}, rows.map(function (r) { return el('tr', {}, r.map(function (c) { return el('td', {}, c); })); }))])); }
function drawLoad(d) {
  var start = Math.ceil(d.now / HALF) * HALF - 48 * HALF, bars = [], all = { requests: 0, errors: 0, ms: 0, max: 0 }, hour = 0;
  for (var i = 0; i < 48; i++) bars.push({ at: start + i * HALF, requests: 0, errors: 0, ms: 0, max: 0 });
  d.buckets.forEach(function (b) {
    [bars[Math.floor((b.at - start) / HALF)], all].forEach(function (x) { if (x) { x.requests += b.requests; x.errors += b.errors; x.ms += b.ms; x.max = Math.max(x.max, b.max); } });
    if (b.at > d.now - 3900000) hour += b.requests;
  });
  if (!all.requests) return $('view').replaceChildren(div('bar', el('h2', { textContent: 'Server load' })), div('empty', 'Nothing counted in the last 24 hours. Requests appear here within a few seconds.'));
  var busy = bars.reduce(function (a, b) { return b.requests > a.requests ? b : a; }), step = Math.pow(10, Math.floor(Math.log10(Math.max(busy.requests, 4))));
  var high = [1, 2, 4, 10].map(function (m) { return m * step; }).find(function (v) { return v >= Math.max(busy.requests, 4); });
  var span = function (b) { return hm(b.at) + ' to ' + hm(b.at + HALF); }, line = el('p', { className: 'small' });
  var rule = function (v) { var r = div('rule', el('span', { textContent: v.toLocaleString() })); r.style.bottom = 100 * v / high + '%'; return r; };
  var slots = bars.map(function (b, k) { var bar = el('i'), s = div('slot', bar); bar.style.height = b.requests ? 'max(2px,' + 100 * b.requests / high + '%)' : '0';
    s.onpointerenter = s.onpointerdown = function () { slotAt = b.at; point(); }; return s; });
  function point() {
    var b = bars.find(function (x) { return x.at === slotAt; });
    slots.forEach(function (s, k) { s.className = 'slot' + (bars[k] === b ? ' at' : ''); });
    line.textContent = b ? span(b) + ': ' + many(b.requests, 'request') + (b.requests ? ', ' + mean(b) + ' on average, slowest ' + top(b) : '') + (b.errors ? ', ' + b.errors + ' failed' : '') : 'Requests every half hour. Busiest: ' + span(busy) + '.';
  }
  var chart = el('div', { className: 'chart', role: 'img', 'aria-label': 'Requests every half hour over the last day, at most ' + busy.requests + '. The table below has the numbers.' }, [rule(high), rule(high / 2)].concat(slots));
  chart.onpointerleave = function () { slotAt = null; point(); }; point();
  var fact = function (name, value) { return div('', [el('dt', { textContent: name }), el('dd', { textContent: value })]); };
  var more = el('details', { open: tableOpen }, [el('summary', { textContent: 'Show as a table' }), table(['Time', 'Requests', 'Average', 'Slowest', 'Failed'], bars.filter(function (b) { return b.requests; }).reverse().map(function (b) { return [span(b), b.requests.toLocaleString(), mean(b), top(b), b.errors.toLocaleString()]; }))]);
  more.ontoggle = function () { tableOpen = more.open; };
  var focused = $('view').contains(document.activeElement) && document.activeElement.tagName === 'SUMMARY';
  $('view').replaceChildren(div('bar', el('h2', { textContent: 'Server load' })), div('list', [
    div('card', [el('dl', { className: 'facts' }, [fact('Requests, last hour', hour.toLocaleString()), fact('Requests, 24 hours', all.requests.toLocaleString()), fact('Average response', mean(all)), fact('Slowest response', top(all)), fact('Failed requests', all.errors.toLocaleString() + (all.errors ? ' (' + (100 * all.errors / all.requests).toFixed(all.errors / all.requests < 0.1 ? 1 : 0) + '%)' : ''))]),
      el('div', {}, [line, chart]), el('div', { className: 'times', 'aria-hidden': 'true' }, [0, 12, 24, 36].map(function (k) { return el('span', { textContent: hm(bars[k].at) }); }).concat(el('span', { textContent: 'Now' }))), more]),
    div('card', [el('h2', { textContent: 'What the requests are for' }), table(['Last 24 hours', 'Requests', 'Share', 'Average', 'Slowest', 'Failed'], d.areas.map(function (a) {
      var share = 100 * a.requests / all.requests, bar = el('i'); bar.style.width = share + '%';
      return [[AREAS[a.area] || a.area, div('track', bar)], a.requests.toLocaleString(), share < 1 ? '<1%' : Math.round(share) + '%', mean(a), top(a), a.errors.toLocaleString()]; })),
      el('p', { className: 'dim small', textContent: 'Counts what the apps and the website ask the server for, not this dashboard. Time a device only spends waiting for news from another one is left out of the response times.' })])]));
  if (focused) $('view').querySelector('summary').focus();
}
var DRAW = { people: drawPeople, load: drawLoad, settings: drawSettings, reports: drawReports, downloads: drawDownloads };

/** Loads the tab, and again every few seconds while the numbers are looked at. */
async function show() {
  var me = ++turn, mine = tab; clearTimeout(timer);
  try {
    var all = await Promise.all([ask('live'), DRAW[mine] ? ask(mine) : null]);
    if (me !== turn) return;
    live = all[0]; got = Date.now(); $('door').hidden = true; $('app').hidden = false; tiles(); $('fresh').className = 'tag on'; $('fresh').textContent = 'Live';
    if (all[1]) DRAW[mine](all[1]); else drawLive();
  } catch (e) { if (e.out || me !== turn) return; $('app').hidden = false; $('fresh').className = 'tag warn'; $('fresh').textContent = e.message; if (!live) $('view').replaceChildren(div('empty', e.message)); }
  next();
}
async function numbers() {
  var me = turn;
  try { var all = await Promise.all([ask('live'), tab === 'load' ? ask('load') : null]), d = all[0]; if (me !== turn) return; if (all[1]) drawLoad(all[1]); live = d; got = Date.now(); tiles(); if (tab === 'live') drawLive(); $('fresh').className = 'tag on'; $('fresh').textContent = 'Live'; }
  catch (e) { if (e.out || me !== turn) return; $('fresh').className = 'tag warn'; $('fresh').textContent = e.message; }
  next();
}
function next() { clearTimeout(timer); if (!document.hidden) timer = setTimeout(numbers, tab === 'live' ? 5000 : 15000); }
document.addEventListener('visibilitychange', function () { if (document.hidden) clearTimeout(timer); else if (!$('app').hidden) numbers(); });

$('phone').onclick = async function () {
  try {
    var d = await ask('link', {}), n = Math.sqrt(d.qr.length), c = el('canvas', { className: 'code', width: n * 8, height: n * 8, role: 'img', 'aria-label': 'Code to scan' }), g = c.getContext('2d');
    for (var i = 0; i < d.qr.length; i++) if (d.qr[i] === '1') g.fillRect((i % n) * 8, Math.floor(i / n) * 8, 8, 8);
    var box = $('box'); box.replaceChildren(el('form', { method: 'dialog' }, [el('h2', { id: 'boxt', textContent: 'Open on another device' }), el('p', { className: 'dim', textContent: 'Scan this with your own phone. It works once, for five minutes, and gives full control: don’t share it.' }), c,
      div('acts', [el('button', { type: 'button', textContent: 'Copy link', on: function () { navigator.clipboard.writeText(d.link).then(function () { say('Link copied'); }, function () { say('Couldn’t copy'); }); } }), el('button', { type: 'submit', className: 'go', textContent: 'Done' })])])); box.showModal();
  } catch (e) { oops(e); }
};
$('leave').onclick = function () { ask('end', {}).then(function () { shut('You are signed out.'); }).catch(oops); };

(async function () {
  var code = location.hash.slice(1); tabs();
  if (code) { history.replaceState(null, '', location.pathname); try { await ask('open', { code: code }); } catch (e) { try { await ask('live'); } catch (x) { return shut(e.message); } } }
  await show(); if (!code || $('app').hidden) return;
  ask('settings').then(function (d) { if (!d.secret) choose(true); }).catch(function () {});
})();
})();
</script></body></html>`;

/** `nonce` marks the only script and styles that the browser may use. */
export const page = (nonce: string) => HTML.replaceAll("NONCE", nonce);
