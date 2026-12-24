// Sends the keys of a connected keyboard (and a TV remote's colour buttons) to src/shortcuts.ts. React Native itself only reports the
// arrows and media buttons. Nothing is taken while a text box has the focus.
const { withMainActivity } = require('expo/config-plugins');

const CODE = `
  private fun shortcut(e: android.view.KeyEvent): String? {
    val k = e.keyCode
    if (e.isAltPressed) return null
    val arrow = when (k) {
      android.view.KeyEvent.KEYCODE_DPAD_LEFT -> "arrowleft"
      android.view.KeyEvent.KEYCODE_DPAD_RIGHT -> "arrowright"
      else -> null
    }
    if (e.isCtrlPressed || e.isMetaPressed) return if (arrow != null) "ctrl+" + arrow else if (k == android.view.KeyEvent.KEYCODE_K) "ctrl+k" else null
    if (arrow != null) return if (e.isShiftPressed) "shift+" + arrow else null // plain arrows move the focus
    return when (k) {
      in android.view.KeyEvent.KEYCODE_A..android.view.KeyEvent.KEYCODE_Z -> ('a' + (k - android.view.KeyEvent.KEYCODE_A)).toString()
      in android.view.KeyEvent.KEYCODE_0..android.view.KeyEvent.KEYCODE_9 -> ('0' + (k - android.view.KeyEvent.KEYCODE_0)).toString()
      android.view.KeyEvent.KEYCODE_SPACE -> " "
      android.view.KeyEvent.KEYCODE_SLASH -> if (e.isShiftPressed) "?" else "/"
      android.view.KeyEvent.KEYCODE_DEL -> "backspace"
      android.view.KeyEvent.KEYCODE_SEARCH -> "/"
      android.view.KeyEvent.KEYCODE_PROG_RED -> "red"
      android.view.KeyEvent.KEYCODE_PROG_GREEN, android.view.KeyEvent.KEYCODE_CAPTIONS -> "green"
      android.view.KeyEvent.KEYCODE_PROG_YELLOW -> "yellow"
      android.view.KeyEvent.KEYCODE_PROG_BLUE -> "blue"
      else -> null
    }
  }
  override fun dispatchKeyEvent(event: android.view.KeyEvent): Boolean {
    if (currentFocus !is android.widget.EditText) {
      val key = shortcut(event)
      val app = (application as? com.facebook.react.ReactApplication)?.reactHost?.currentReactContext
      if (key != null && app != null) {
        val held = event.repeatCount > 0 && !key.startsWith("shift+") && key != "backspace"
        if (event.action == android.view.KeyEvent.ACTION_DOWN && !held) app.emitDeviceEvent("mujikKey", key)
        return true
      }
    }
    return super.dispatchKeyEvent(event)
  }
`;

module.exports = (config) =>
  withMainActivity(config, (cfg) => {
    const src = cfg.modResults.contents;
    if (src.includes('mujikKey')) return cfg;
    const at = src.lastIndexOf('}');
    if (at < 0 || !src.includes('class MainActivity')) throw new Error('withKeys: MainActivity looks different from what this plugin expects');
    cfg.modResults.contents = src.slice(0, at) + CODE + src.slice(at);
    return cfg;
  });
