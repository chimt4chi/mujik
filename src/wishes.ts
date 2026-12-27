/**
 * What somebody means who talks to the app, as far as that can be told without asking the server: plain commands, which should work
 * at once and even when the assistant cannot be reached, and a fair guess at everything else. English, and the commonest in Hindi.
 */
export type Do = 'play' | 'offer' | 'queue' | 'next_up' | 'yes' | 'no' | 'pause' | 'resume' | 'next' | 'previous' | 'like' | 'louder' | 'quieter' | 'lyrics' | 'liked' | 'hum' | 'bye' | 'chat';
/** `find`: searches, best first. `pick`: which of the songs offered, from 1; 0 for none in particular. `say`: {song} stands for the song that is found. */
export type Plan = { do: Do; find: string[]; pick: number; say: string; lang: string };

const plan = (x: Do, find: string[] = [], pick = 0): Plan => ({ do: x, find, pick, say: '', lang: '' });
const HINDI = /[\u0900-\u097f]/;
/** Without capitals, punctuation and the polite words around it. */
export const plain = (words: string): string => {
  const x = words.toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  const bare = x.replace(/^((hey|hi|hello|ok|okay) (mujik|music|magic)|please|can you|could you|will you|would you|now|zara|कृपया|ज़रा)\s+/, '').replace(/\s+(please|for me|now|na|yaar|प्लीज़|ना)$/, '');
  return bare || x;
};

const SIMPLE: [Do, RegExp][] = [
  ['pause', /^(pause|stop|(pause|stop) (it|this|the|playing)( music| song)?|(gaana |music )?(ruko|roko|band karo|bandh karo)|(गाना )?(रुको|रोको|बंद करो))$/],
  ['resume', /^(resume|continue|unpause|keep playing|play|start|go on|(phir se )?chalu karo|चालू करो)$/],
  ['next', /^(next|skip|skip (this|it|this song|this one)|next (song|one|track)|(play )?(the )?next (song|one|track)|agla|agla gaana|अगला|अगला गाना)$/],
  ['previous', /^(previous|go back|(play )?(the )?(previous|last) (song|one|track)|pichla|pichla gaana|पिछला|पिछला गाना)$/],
  ['louder', /^(louder|volume up|turn (it|the volume) up|(turn )?up the volume|(awaaz|volume) (badhao|badha do)|(आवाज़|आवाज|वॉल्यूम) (बढ़ाओ|बढ़ा दो|बढ़ाओ))$/],
  ['quieter', /^(quieter|softer|volume down|turn (it|the volume) down|(turn )?down the volume|(awaaz|volume) (kam karo|kam kar do)|(आवाज़|आवाज|वॉल्यूम) कम (करो|कर दो))$/],
  ['like', /^((i )?(like|love) (this|it|this song|this one)|(add|save) (this|it|this song) to (my )?(liked|liked songs|favou?rites))$/],
  ['lyrics', /^((show|open)( me)?( the)? lyrics|lyrics)$/],
  ['liked', /^play (my |the )?(liked|favou?rite) (songs|music)$|^play my (likes|favou?rites)$|^mere (pasandida|favourite) gaane( bajao| chalao)?$|^मेरे पसंदीदा गाने( बजाओ| चलाओ)?$/],
  ['hum', /^((let me|i want to|ill|i will|can i|may i|i can) (hum|whistle|sing)( it| the tune| a tune| something)?|hum( it| a tune)?|listen to my humming|main (gungunata|gungunati) (hu|hoon|hun)|(मैं )?गुनगुनाता हूँ|(मैं )?गुनगुनाती हूँ)$/],
  ['bye', /^((good ?)?bye|thats (all|it)|thank you|thanks|never ?mind|cancel|close|exit|quit|nothing|shukriya|bas|धन्यवाद|शुक्रिया|बस)$/],
];
const YES = /^(yes|yeah|yep|yup|sure|ok|okay|right|correct|exactly|perfect|thats (it|the one|right|correct)|that one|this one|(yes |yeah |ok |okay )?(play|start) (it|that|this|that one|this one)|play|yes please|haa?n|haa?n ji|ji haa?n|ji|sahi|wahi|yahi|chalao|bajao|हाँ|हां|जी|जी हाँ|यही|वही|सही|चलाओ|बजाओ)$/;
const NO = /^(no|nope|nah|no thanks|(no )?not (that|this|it)( one)?|wrong|wrong (one|song)|no thats not it|thats not it|(something|anything) else|another|another one|the other one|next one|nahi|nahin|nahi yaar|doosra|dusra|koi aur|नहीं|दूसरा|कोई और)$/;
const NUMBERS: RegExp[] = [/\b(first|1st|1|one|pehla)\b|पहला/, /\b(second|2nd|2|two|doosra|dusra)\b|दूसरा/, /\b(third|3rd|3|three|teesra)\b|तीसरा/, /\b(fourth|4th|4|four)\b|चौथा/, /\b(fifth|5th|5|five)\b|पाँचवाँ|पांचवां/];
const PICK = /^((yes|yeah|no|play|its|haa?n) )?((play )?(the )?(\w+|\S+) (one|song|wala|वाला)|(number|no|option) \w+|(the )?(first|second|third|fourth|fifth|last)|पहला|तीसरा|चौथा)$/;

/** A plain command, or an answer to what was `offered` (that many songs); null for anything that needs thinking about. */
export function atOnce(words: string, offered: number): Plan | null {
  const x = plain(words);
  if (offered) {
    if (NO.test(x)) return plan('no');
    if (YES.test(x)) return plan('yes', [], 1);
    if (PICK.test(x)) {
      const which = x.replace(/(?<!\b(number|no|option)) (one|song|wala|वाला)$/, ''); // the “one” of “the second one”
      const n = /\blast\b/.test(which) ? offered : NUMBERS.findIndex((r) => r.test(which)) + 1;
      if (n > 0 && n <= offered) return plan('yes', [], n);
    }
  }
  const hit = SIMPLE.find(([, r]) => r.test(x));
  return hit ? plan(hit[0]) : null;
}

const PLAY = /^(?:play|put on|start|i (?:want|would like|d like|wanna) (?:to )?(?:hear|listen to)|bajao|chalao|sunao|lagao)\s+(?:me\s+)?(.+)$/;
const PLAY_LAST = /^(.+?)\s+(?:bajao|baja do|chalao|chala do|sunao|suna do|lagao|laga do|बजाओ|बजा दो|चलाओ|चला दो|सुनाओ|सुना दो|लगाओ|लगा दो)$/;
const WHICH = /^(?:(?:find|search|look)(?: for)?(?: me)?|whats|what is|which is|what|which|do you know|(?:im|i am) looking for)?\s*(?:(?:the|that|this|a) )?(?:song|one|gaana)?\s*(?:called|named|(?:that |which |where |it )?(?:goes|says|sings|has the words|with the words|starts with)(?: like)?|like|is it)\s+(.+)$/;
const FIND = /^(?:find|search|look)(?: for)?(?: me)?\s+(?:the song\s+)?(.+)$/;

/** Makes the best of it without the assistant: something to play, or words to look a song up by. */
export function guess(words: string): Plan {
  const x = plain(words), p = PLAY.exec(x)?.[1] ?? PLAY_LAST.exec(x)?.[1];
  if (p) return plan('play', [p.replace(/^(the song|song|some|something)\s+(?=.)/, '')]);
  const w = WHICH.exec(x)?.[1] ?? FIND.exec(x)?.[1];
  if (w) return plan('offer', [w]);
  return plan(x.split(' ').length > 4 ? 'offer' : 'play', [x]);
}

/** Somebody humming, as a recogniser writes it down. */
export const onlyHummed = (words: string): boolean =>
  /^((h+m+|m{2,}h*|u+h*m+|hu+n+|aa+h*|oo+h*|o+h+|la+|na+|da+|ta+|ra+|ba+|doo+|dum+|tu+|du+|hey+|हम्म+|ला+|ना+|हूँ|हूं|म्म+|आ+)(\s+|$))+$/.test(plain(words)) && !/^(na|ta|da|ना|la|ha+n?)$/.test(plain(words));

/** The languages it can listen for. */
export const TONGUES: [code: string, name: string, taste?: string][] = [
  ['en-IN', 'English (India)'], ['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['hi-IN', 'हिन्दी', 'Hindi'], ['pa-IN', 'ਪੰਜਾਬੀ', 'Punjabi'], ['ta-IN', 'தமிழ்', 'Tamil'],
  ['te-IN', 'తెలుగు', 'Telugu'], ['bn-IN', 'বাংলা', 'Bengali'], ['mr-IN', 'मराठी', 'Marathi'], ['kn-IN', 'ಕನ್ನಡ', 'Kannada'], ['ml-IN', 'മലയാളം', 'Malayalam'], ['ko-KR', '한국어', 'Korean'],
  ['es-ES', 'Español', 'Spanish'], ['ja-JP', '日本語', 'Japanese'],
];
const INDIAN = new Set(TONGUES.filter(([c]) => /-IN$/.test(c)).map(([, , t]) => t));
/** Which one to begin with: that of the device, though Indian English for whoever listens to Indian songs, so that their names are understood. */
export function tongueFor(device: string, tastes: string[]): string {
  if (/^en/i.test(device)) return tastes.some((t) => INDIAN.has(t)) || /-IN$/i.test(device) ? 'en-IN' : TONGUES.find(([c]) => c.toLowerCase() === device.toLowerCase())?.[0] ?? 'en-US';
  return TONGUES.find(([c]) => c.slice(0, 2) === device.slice(0, 2).toLowerCase())?.[0] ?? 'en-US';
}

/** What the app says by itself, in English and Hindi. */
const LINES = {
  ready: ['What would you like to hear?', 'क्या सुनना चाहेंगे?'],
  humNow: ['Go on, hum it. Ten seconds is enough.', 'गुनगुनाइए, दस सेकंड काफ़ी हैं।'],
  tune: ['I heard a tune but no words. Hum it once more and I’ll go by the melody.', 'धुन सुनाई दी, पर शब्द नहीं। एक बार फिर गुनगुनाइए।'],
  quiet: ['I didn’t hear anything. Tap the microphone to try again.', 'कुछ सुनाई नहीं दिया। माइक दबाकर फिर कोशिश कीजिए।'],
  denied: ['I can’t hear you yet. Allow the microphone for Mujik in your settings, then try again.', 'सेटिंग्स में Mujik को माइक की अनुमति दीजिए, फिर कोशिश कीजिए।'],
  none: ['This device can’t turn speech into words. Try Mujik on your phone.', 'यह डिवाइस आवाज़ नहीं समझ सकता। फ़ोन पर Mujik आज़माइए।'],
  update: ['Install the newest version of Mujik and I can listen to a tune too.', 'नया Mujik इंस्टॉल कीजिए, फिर मैं धुन भी सुन सकूँगा।'],
  humPhone: ['Humming works on your phone. Open Mujik there and tap the microphone.', 'गुनगुनाने के लिए फ़ोन पर Mujik खोलिए और माइक दबाइए।'],
  offline: ['I couldn’t reach the internet just now. Try again in a moment.', 'अभी इंटरनेट नहीं मिला। थोड़ी देर में फिर कोशिश कीजिए।'],
  humOff: ['I can’t recognise humming yet. Sing or say a few words from the song instead.', 'मैं अभी धुन नहीं पहचान सकता। गाने के कुछ शब्द बोलिए।'],
  busy: ['That’s all I can do for today. Search by typing still works.', 'आज के लिए इतना ही। लिखकर खोजना अब भी चलेगा।'],
  noTune: ['I couldn’t place that tune. The chorus works best, a little louder.', 'यह धुन पहचान नहीं पाया। मुखड़ा थोड़ा ज़ोर से गुनगुनाइए।'],
  noSong: ['I couldn’t find that. Try the artist, or a few words from the song.', 'यह नहीं मिला। कलाकार का नाम या गाने के कुछ शब्द बोलिए।'],
  play: ['Here’s {song}.', 'लीजिए, {song}।'],
  offer: ['I found {song}. Shall I play it?', 'मुझे {song} मिला। चलाऊँ?'],
  isTune: ['That sounds like {song}. Is that it?', 'यह {song} लगता है। यही है?'],
  maybeTune: ['I’m not certain, but it could be {song}. Is that it?', 'पक्का नहीं, पर शायद {song}। यही है?'],
  other: ['How about {song}?', 'फिर {song}?'],
  noMore: ['Then I’m out of ideas. Hum it, or tell me more words from it.', 'और कुछ नहीं सूझा। गुनगुनाइए, या कुछ और शब्द बोलिए।'],
  queued: ['{song} is in your queue.', '{song} कतार में है।'],
  nextUp: ['{song} comes next.', 'अगला गाना {song}।'],
  liked: ['Added to your liked songs.', 'पसंदीदा गानों में जोड़ दिया।'],
  noLiked: ['You haven’t liked any songs yet.', 'अभी कोई पसंदीदा गाना नहीं है।'],
  idle: ['Nothing is playing right now. What would you like to hear?', 'अभी कुछ नहीं चल रहा। क्या सुनना चाहेंगे?'],
  sorry: ['Say that once more?', 'एक बार फिर कहिए?'],
} as const;
export type Line = keyof typeof LINES;
export const line = (k: Line, lang: string): string => LINES[k][/^hi/.test(lang) ? 1 : 0];
/** The song's name as it is shown, and as it is read aloud: without “(From …)” and the like. */
export const withSong = (text: string, title: string, artist: string, aloud = false): string => {
  const whole = title.replace(/\s*[([].*?[)\]]/g, '').replace(/\s+-\s+.*$/, '').trim() || title;
  const name = whole.length > 50 ? whole.slice(0, 50).replace(/[\s,]+\S*$/, '') : whole, by = artist.split(/,| & /)[0].trim(), quoted = aloud ? name : `“${name}”`;
  return text.replace('{song}', () => (!by ? quoted : HINDI.test(text) ? `${by} का ${quoted}` : /^[\p{ASCII}’“”…]*$/u.test(text) && /\b(the|to|is|it|here|i|play|shall|you|your|that|how|comes)\b/i.test(text) ? `${quoted} by ${by}` : `${quoted}, ${by}`));
};
