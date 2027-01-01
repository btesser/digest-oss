import SwiftUI
import WebKit

struct JournalView: UIViewRepresentable {
  let server: URL
  @Binding var failure: String?
  @ObservedObject var shortcut: Shortcuts

  func makeCoordinator() -> Coordinator { Coordinator(self) }
  func makeUIView(context: Context) -> WKWebView {
    let config = WKWebViewConfiguration()
    config.applicationNameForUserAgent = "DigestMobile/1"
    let view = WKWebView(frame: .zero, configuration: config)
    view.navigationDelegate = context.coordinator
    view.uiDelegate = context.coordinator
    view.scrollView.contentInsetAdjustmentBehavior = .never
    view.allowsBackForwardNavigationGestures = true
    view.isOpaque = false
    view.load(URLRequest(url: server, cachePolicy: .reloadIgnoringLocalCacheData))
    return view
  }
  func updateUIView(_ view: WKWebView, context: Context) {
    context.coordinator.openShortcut(view)
  }

  final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    let parent: JournalView
    weak var host: UIViewController?
    var ready = false
    var downloads: [ObjectIdentifier: URL] = [:]

    init(_ parent: JournalView) { self.parent = parent }

    func trusted(_ url: URL) -> Bool {
      let base = parent.server
      return url.scheme == "https" && url.host == base.host && url.port == base.port
        && url.user == nil && url.password == nil
        && url.path(percentEncoded: true).hasPrefix(base.path(percentEncoded: true))
    }
    func openShortcut(_ view: WKWebView) {
      guard ready, let action = parent.shortcut.action, let url = view.url, trusted(url) else {
        return
      }
      DispatchQueue.main.async { [weak self] in
        guard let self, parent.shortcut.action == action else { return }
        parent.shortcut.action = nil
        if url.path == parent.server.path {
          view.evaluateJavaScript("location.hash = '\(action)'")
        } else if let destination = URL(string: "#" + action, relativeTo: parent.server) {
          view.load(URLRequest(url: destination.absoluteURL))
        }
      }
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
      ready = true
      host = webView.window?.rootViewController
      openShortcut(webView)
    }
    func webView(
      _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
      decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
      guard let url = action.request.url else {
        decisionHandler(.cancel)
        return
      }
      if action.shouldPerformDownload && (trusted(url) || url.scheme == "blob") {
        decisionHandler(.download)
      } else if trusted(url) {
        decisionHandler(.allow)
      } else {
        decisionHandler(.cancel)
        if url.scheme == "https" && action.navigationType == .linkActivated {
          UIApplication.shared.open(url)
        }
      }
    }
    func webView(
      _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
      for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
      if let url = navigationAction.request.url, trusted(url) {
        webView.load(navigationAction.request)
      }
      return nil
    }
    func webView(
      _ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
      decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
    ) {
      if let http = response.response as? HTTPURLResponse, response.isForMainFrame {
        if http.statusCode >= 400 {
          parent.failure =
            http.statusCode == 401
            ? "This phone needs a new pairing code." : "Digest is unavailable."
          decisionHandler(.cancel)
          return
        }
        if http.value(forHTTPHeaderField: "Content-Disposition")?.contains("attachment") == true {
          decisionHandler(.download)
          return
        }
      }
      decisionHandler(.allow)
    }
    func webView(
      _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
      withError error: Error
    ) {
      if (error as NSError).code != NSURLErrorCancelled {
        parent.failure = "Couldn’t reach your journal. Check your network or VPN."
      }
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
      self.webView(webView, didFailProvisionalNavigation: navigation, withError: error)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
      parent.failure = "Reload your journal to continue."
    }
    func webView(
      _ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload
    ) {
      download.delegate = self
    }
    func webView(
      _ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload
    ) {
      download.delegate = self
    }
    func download(
      _ download: WKDownload, decideDestinationUsing response: URLResponse,
      suggestedFilename: String,
      completionHandler: @escaping (URL?) -> Void
    ) {
      let dir = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
      do {
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let file = dir.appending(component: (suggestedFilename as NSString).lastPathComponent)
        downloads[ObjectIdentifier(download)] = file
        completionHandler(file)
      } catch { completionHandler(nil) }
    }
    func downloadDidFinish(_ download: WKDownload) {
      guard let file = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
      let share = UIActivityViewController(activityItems: [file], applicationActivities: nil)
      share.completionWithItemsHandler = { _, _, _, _ in
        try? FileManager.default.removeItem(at: file.deletingLastPathComponent())
      }
      host?.present(share, animated: true)
    }
    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
      if let file = downloads.removeValue(forKey: ObjectIdentifier(download)) {
        try? FileManager.default.removeItem(at: file.deletingLastPathComponent())
      }
      let alert = UIAlertController(
        title: "Export failed", message: "Check your connection and try again.",
        preferredStyle: .alert)
      alert.addAction(UIAlertAction(title: "OK", style: .default))
      host?.present(alert, animated: true)
    }
    func webView(
      _ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
      initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void
    ) {
      guard let host else {
        completionHandler(false)
        return
      }
      let alert = UIAlertController(title: "Digest", message: message, preferredStyle: .alert)
      alert.addAction(
        UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
      alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
      host.present(alert, animated: true)
    }
  }
}
