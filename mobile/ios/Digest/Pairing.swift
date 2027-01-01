import Foundation
import WebKit

struct Invitation {
  let server: URL
  private let code: String

  init?(_ input: String) {
    let text = input.trimmingCharacters(in: .whitespacesAndNewlines)
    guard text.utf8.count <= 400,
      let parts = URLComponents(string: text), parts.scheme == "https",
      parts.host?.isEmpty == false, parts.user == nil, parts.password == nil,
      parts.query == nil, parts.path.hasSuffix("/"),
      let fragment = parts.fragment, fragment.hasPrefix("digest-pair="),
      let base = URL(string: String(text.prefix(while: { $0 != "#" }))),
      base.absoluteString.hasSuffix("/")
    else { return nil }
    let token = String(fragment.dropFirst("digest-pair=".count))
    guard token.range(of: "^[A-Za-z0-9_-]{43}$", options: .regularExpression) != nil else {
      return nil
    }
    server = base
    code = token
  }

  @MainActor func redeem() async throws {
    let session = URLSession(configuration: .ephemeral, delegate: NoRedirect(), delegateQueue: nil)
    defer { session.invalidateAndCancel() }
    var request = URLRequest(url: server.appending(path: "api/phones/pair"), timeoutInterval: 15)
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.httpBody = try JSONSerialization.data(withJSONObject: [
      "code": code, "server": server.absoluteString, "platform": "iPhone",
    ])
    let (_, response) = try await session.data(for: request)
    guard let http = response as? HTTPURLResponse, http.statusCode == 200,
      let headers = http.allHeaderFields as? [String: String],
      let cookie = HTTPCookie.cookies(withResponseHeaderFields: headers, for: server)
        .first(where: {
          $0.name == "__Secure-digest-phone" && $0.isSecure && $0.isHTTPOnly
            && $0.domain == server.host && $0.path == server.path(percentEncoded: true)
        })
    else { throw URLError(.userAuthenticationRequired) }
    await WKWebsiteDataStore.default().httpCookieStore.setCookie(cookie)
  }
}

private final class NoRedirect: NSObject, URLSessionTaskDelegate {
  func urlSession(
    _ session: URLSession, task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
    completionHandler: @escaping (URLRequest?) -> Void
  ) {
    completionHandler(nil)
  }
}
