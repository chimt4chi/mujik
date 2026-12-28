import ExpoModulesCore
import UIKit

public class MujikFeedbackModule: Module {
  public func definition() -> ModuleDefinition {
    Name("MujikFeedback")
    AsyncFunction("tap") { (strong: Bool) in
      UIImpactFeedbackGenerator(style: strong ? .medium : .light).impactOccurred()
    }.runOnQueue(.main)
  }
}
