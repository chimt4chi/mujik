/**
 * One "go back" stack for the whole app, fed by the browser's Back button on web and the system back gesture on Android.
 * Each entry undoes one step (a section change, a page opened on top of another). With nothing left, Back leaves the app as usual.
 */
import { BackHandler, Platform } from 'react-native';

const stack: (() => void)[] = [];

/* Web: the browser's history gets one entry for every step. It moves back only some time after it is told to, and an entry added in
 * between ends up in the wrong place, until one Back too many leaves the app. So only one thing happens at a time, and a step that is
 * dropped keeps its entry for a moment: often another step takes it over. */
const run = `${Date.now()}.${Math.random()}`; // entries of an earlier visit to this page do not count
const depth = (): number => { const at = window.history.state; return at?.run === run ? at.mujik : 0; };
let moving = false, timer: ReturnType<typeof setTimeout> | undefined;

function arrived() {
  clearTimeout(timer);
  moving = false;
  match();
}
/** Gives the history as many entries as there are steps. */
function match() {
  if (moving) return;
  clearTimeout(timer);
  for (let n = depth() + 1; n <= stack.length; n++) window.history.pushState({ mujik: n, run }, '');
  if (depth() > stack.length) timer = setTimeout(() => {
    moving = true;
    timer = setTimeout(arrived, 1000); // in case the browser never says that it has moved
    window.history.go(stack.length - depth());
  }, 60);
}

if (Platform.OS === 'web') {
  window.addEventListener('popstate', () => {
    if (!moving) for (const left = depth(); stack.length > left;) stack.pop()?.();
    arrived();
  });
} else {
  BackHandler.addEventListener('hardwareBackPress', () => {
    const undo = stack.pop();
    undo?.();
    return !!undo;
  });
}

/** Adds a step. The returned function drops it again, for when the app itself leaves that page. */
export function pushBack(undo: () => void): () => void {
  const entry = () => undo();
  stack.push(entry);
  if (Platform.OS === 'web') match();
  return () => {
    const i = stack.lastIndexOf(entry);
    if (i < 0) return;
    stack.splice(i, 1);
    if (Platform.OS === 'web') match();
  };
}
