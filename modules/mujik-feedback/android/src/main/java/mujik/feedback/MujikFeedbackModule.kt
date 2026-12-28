package mujik.feedback

import android.view.HapticFeedbackConstants
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class MujikFeedbackModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MujikFeedback")
    AsyncFunction("tap") { strong: Boolean ->
      val type = if (strong) HapticFeedbackConstants.LONG_PRESS else HapticFeedbackConstants.VIRTUAL_KEY
      appContext.currentActivity?.window?.decorView?.performHapticFeedback(type)
      Unit
    }.runOnQueue(Queues.MAIN)
  }
}
