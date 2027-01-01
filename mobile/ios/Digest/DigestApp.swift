import AVFoundation
import SwiftUI
import VisionKit
import WebKit

private let green = Color(red: 0.21, green: 0.36, blue: 0.29)
private let paper = Color(red: 0.97, green: 0.965, blue: 0.95)

@main
struct DigestApp: App {
  @UIApplicationDelegateAdaptor(AppDelegate.self) var delegate
  @Environment(\.scenePhase) var phase
  @AppStorage("server") var address = ""
  @State private var failure: String?
  @State private var reloadID = UUID()
  @State private var forgetting = false

  var body: some Scene {
    WindowGroup {
      ZStack {
        paper.ignoresSafeArea()
        if let server = URL(string: address), server.scheme == "https" {
          if let failure {
            VStack(spacing: 20) {
              Image(systemName: "leaf").font(.largeTitle)
              Text(failure).font(.title2).multilineTextAlignment(.center)
              Text(server.host ?? address).foregroundStyle(.secondary)
              Button("Try again") { self.failure = nil }.buttonStyle(.borderedProminent)
                .foregroundStyle(.white)
              Button("Forget this server") { forgetting = true }
              Text("If you’re offline, revoke this phone under Connections on your computer.")
                .font(.footnote).multilineTextAlignment(.center)
            }.padding(30)
          } else {
            JournalView(server: server, failure: $failure, shortcut: Shortcuts.shared)
              .id(reloadID)
          }
        } else {
          ConnectView { server in
            address = server.absoluteString
            reloadID = UUID()
          }
        }
        if phase != .active {
          paper.ignoresSafeArea().overlay(Image(systemName: "leaf").font(.largeTitle))
        }
      }
      .tint(green)
      .preferredColorScheme(.light)
      .confirmationDialog("Remove this phone’s local access?", isPresented: $forgetting) {
        Button("Forget server", role: .destructive) {
          let store = WKWebsiteDataStore.default()
          store.removeData(
            ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast
          ) {
            address = ""
            failure = nil
          }
        }
      }
    }
  }
}

struct ConnectView: View {
  let connected: (URL) -> Void
  @State private var link = ""
  @State private var scanning = false
  @State private var pasting = false
  @State private var busy = false
  @State private var error = ""

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 22) {
        HStack(spacing: 9) {
          Image(systemName: "leaf").foregroundStyle(.white).frame(width: 38, height: 38).background(
            green, in: Circle())
          Text("digest.").font(.system(size: 34, weight: .semibold, design: .serif)).tracking(-1)
        }.padding(.vertical, 16)
        ZStack {
          ForEach(0..<3) { i in
            Circle().stroke(green.opacity(0.13), lineWidth: 1)
              .frame(width: CGFloat(108 + 52 * i))
          }
          HStack(spacing: 8) {
            Image(systemName: "desktopcomputer")
            Image(systemName: "ellipsis").font(.body)
            Image(systemName: "iphone")
          }.font(.largeTitle)
        }.frame(maxWidth: .infinity).frame(height: 175).background(
          Color(red: 0.89, green: 0.92, blue: 0.86), in: RoundedRectangle(cornerRadius: 30)
        ).clipShape(RoundedRectangle(cornerRadius: 30))
        Text("Connect your journal").font(.system(size: 33, weight: .medium, design: .serif))
          .tracking(-1)
        Text(
          "On your computer, open Digest, go to **Connections** and choose **Pair a phone**. Scan the code here within five minutes."
        ).lineSpacing(4)
        if let invitation = Invitation(link) {
          Text(invitation.server.absoluteString).font(.headline).textSelection(.enabled)
          Button {
            busy = true
            error = ""
            Task {
              defer { busy = false }
              do {
                try await invitation.redeem()
                connected(invitation.server)
              } catch URLError.userAuthenticationRequired {
                error = "Pairing failed. Get a fresh code from your server."
                link = ""
              } catch {
                self.error =
                  "Couldn’t reach Digest. Check HTTPS and your network or VPN, then retry."
              }
            }
          } label: {
            Label(busy ? "Connecting…" : "Connect to server", systemImage: "lock").frame(
              maxWidth: .infinity, minHeight: 35)
          }
          .buttonStyle(.borderedProminent).foregroundStyle(.white)
          Button("Use another code") {
            link = ""
            error = ""
          }
        } else {
          if DataScannerViewController.isSupported {
            Button {
              error = ""
              Task {
                guard await AVCaptureDevice.requestAccess(for: .video),
                  DataScannerViewController.isAvailable
                else {
                  error =
                    "Camera unavailable. Allow camera access in Settings or paste a pairing link."
                  return
                }
                scanning = true
              }
            } label: {
              Label("Scan pairing code", systemImage: "qrcode.viewfinder").frame(
                maxWidth: .infinity, minHeight: 35)
            }.buttonStyle(.borderedProminent).foregroundStyle(.white)
          }
          if pasting || !DataScannerViewController.isSupported {
            SecureField("Paste pairing link", text: $link)
              .accessibilityIdentifier("pairingLink").textInputAutocapitalization(.never)
              .autocorrectionDisabled().textFieldStyle(.roundedBorder)
            if !link.isEmpty { Text("Paste the full HTTPS pairing link.").font(.footnote) }
          } else {
            Button("Paste pairing link") { pasting = true }.frame(maxWidth: .infinity)
          }
        }
        if !error.isEmpty { Text(error).foregroundStyle(.red) }
        Label("Only connect to a server you recognize.", systemImage: "lock.shield").font(.footnote)
      }
      .disabled(busy).foregroundStyle(green).padding(.horizontal, 26).padding(.vertical, 20)
    }
    .sheet(isPresented: $scanning) {
      NavigationStack {
        Scanner { value in
          scanning = false
          if Invitation(value) != nil {
            link = value
          } else {
            error = "That code isn’t a Digest pairing link."
          }
        }.toolbar { Button("Cancel") { scanning = false } }
      }
    }
  }
}

struct Scanner: UIViewControllerRepresentable {
  let onCode: (String) -> Void
  func makeCoordinator() -> Coordinator { Coordinator(onCode) }
  func makeUIViewController(context: Context) -> DataScannerViewController {
    let scanner = DataScannerViewController(recognizedDataTypes: [.barcode(symbologies: [.qr])])
    scanner.delegate = context.coordinator
    do { try scanner.startScanning() } catch { DispatchQueue.main.async { onCode("") } }
    return scanner
  }
  func updateUIViewController(_ vc: DataScannerViewController, context: Context) {}
  final class Coordinator: NSObject, DataScannerViewControllerDelegate {
    let onCode: (String) -> Void
    init(_ onCode: @escaping (String) -> Void) { self.onCode = onCode }
    func dataScanner(
      _ dataScanner: DataScannerViewController, didAdd addedItems: [RecognizedItem],
      allItems: [RecognizedItem]
    ) {
      for item in addedItems {
        if case .barcode(let barcode) = item, let value = barcode.payloadStringValue {
          dataScanner.stopScanning()
          onCode(value)
          break
        }
      }
    }
  }
}
