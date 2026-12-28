import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import { isTV } from './tv';

// Older builds can receive the controls over the air before the native module.
const feedback = isTV || Platform.OS === 'web' ? null :
  requireOptionalNativeModule<{ tap(strong: boolean): Promise<void> }>('MujikFeedback');

export function tapFeedback(strong = false) {
  void feedback?.tap(strong).catch(() => {});
}
