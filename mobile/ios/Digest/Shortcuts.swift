import SwiftUI

@MainActor final class Shortcuts: ObservableObject {
  static let shared = Shortcuts()
  @Published var action: String?
  let items = [
    ("meal", "Log meal", "fork.knife"), ("symptom", "Log symptom", "waveform.path.ecg"),
    ("stool", "Log bowel movement", "drop"), ("routine", "Open routine", "pills"),
  ]
  func receive(_ item: UIApplicationShortcutItem) {
    if items.contains(where: { $0.0 == item.type }) { action = item.type }
  }
}

final class AppDelegate: NSObject, UIApplicationDelegate {
  func application(
    _ application: UIApplication, configurationForConnecting session: UISceneSession,
    options: UIScene.ConnectionOptions
  ) -> UISceneConfiguration {
    application.shortcutItems = Shortcuts.shared.items.map {
      UIApplicationShortcutItem(
        type: $0.0, localizedTitle: $0.1, localizedSubtitle: nil,
        icon: UIApplicationShortcutIcon(systemImageName: $0.2))
    }
    if let item = options.shortcutItem { Shortcuts.shared.receive(item) }
    let config = UISceneConfiguration(name: nil, sessionRole: session.role)
    config.delegateClass = SceneDelegate.self
    return config
  }
}

final class SceneDelegate: NSObject, UIWindowSceneDelegate {
  func windowScene(
    _ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem,
    completionHandler: @escaping (Bool) -> Void
  ) {
    Shortcuts.shared.receive(shortcutItem)
    completionHandler(true)
  }
}
