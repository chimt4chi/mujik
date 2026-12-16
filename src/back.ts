/**
 * One "go back" stack for the whole app, fed by the browser's Back button on web and the system back gesture on Android.
 * Each entry undoes one step (a section change, a page opened on top of another). With nothing left, Back leaves the app as usual.
 */
import { BackHandler, Platform } from 'react-native';

const stack: (() => void)[] = [];
let ignore = 0; // web: history.back() calls we made ourselves

if (Platform.OS === 'web') {
  window.addEventListener('popstate', () => {
    if (ignore > 0) ignore--;
    else stack.pop()?.();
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
  if (Platform.OS === 'web') window.history.pushState({ mujik: stack.length }, '');
  return () => {
    const i = stack.lastIndexOf(entry);
    if (i < 0) return;
    stack.splice(i, 1);
    if (Platform.OS === 'web') { ignore++; window.history.back(); }
  };
}
