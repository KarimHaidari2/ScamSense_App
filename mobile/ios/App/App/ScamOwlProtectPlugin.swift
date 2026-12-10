import AuthenticationServices
import Capacitor
import CallKit
import Foundation

/// The bridge between the ScamOwl app screens (web) and the iPhone's own protection.
/// From the app: Capacitor.Plugins.ScamOwlProtect.status() / enableCalls() / setBlock({block}) / refreshList().
@objc(ScamOwlProtectPlugin)
public class ScamOwlProtectPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ScamOwlProtectPlugin"
    public let jsName = "ScamOwlProtect"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "enableCalls", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setBlock", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "refreshList", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "testCall", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "webAuth", returnType: CAPPluginReturnPromise)
    ]
    private var authSession: ASWebAuthenticationSession?

    /// Google sign-in in Apple's own secure sign-in window (Google doesn't allow it inside an app's web view).
    /// The sign-in page ends at scamowl.app/auth-done.html, which hands the answer back as scamowl://auth?…
    /// From the app: webAuth({url: "https://accounts.google.com/…"}) → {url: "scamowl://auth?code=…"}.
    @objc func webAuth(_ call: CAPPluginCall) {
        guard let s = call.getString("url"), let url = URL(string: s), url.scheme == "https" else {
            call.reject("That sign-in address isn't right.")
            return
        }
        DispatchQueue.main.async {
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: "scamowl") { back, error in
                self.authSession = nil
                if let back = back {
                    call.resolve(["url": back.absoluteString])
                } else if let e = error as? ASWebAuthenticationSessionError, e.code == .canceledLogin {
                    call.reject("The sign-in window was closed.", "CANCELLED")
                } else {
                    call.reject(error?.localizedDescription ?? "Sign-in didn't finish.")
                }
            }
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = false
            self.authSession = session
            if !session.start() { call.reject("The sign-in window didn't open.") }
        }
    }
    static let callsExtension = "app.scamowl.calls"

    private func listCount() -> Int {
        guard let url = ScamOwlShared.listFile, let data = try? Data(contentsOf: url),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let list = obj["numbers"] as? [Any] else { return 0 }
        return list.count
    }

    @objc func status(_ call: CAPPluginCall) {
        CXCallDirectoryManager.sharedInstance.getEnabledStatusForExtension(withIdentifier: Self.callsExtension) { st, _ in
            call.resolve([
                "platform": "ios",
                "calls": st == .enabled,
                "callsSupported": true,
                // iOS doesn't tell apps if the text filter is on; the app shows how to turn it on.
                "texts": NSNull(),
                "block": ScamOwlShared.block,
                "listCount": self.listCount()
            ])
        }
    }

    /// Opens Settings → Phone → Call Blocking & Identification, where the person turns ScamOwl on.
    @objc func enableCalls(_ call: CAPPluginCall) {
        CXCallDirectoryManager.sharedInstance.openSettings { _ in self.status(call) }
    }

    @objc func setBlock(_ call: CAPPluginCall) {
        ScamOwlShared.block = call.getBool("block") ?? false
        CXCallDirectoryManager.sharedInstance.reloadExtension(withIdentifier: Self.callsExtension) { _ in self.status(call) }
    }

    /// "Test my call protection": the number shows as "Scam Likely (TEST)" for a few minutes.
    /// From the app: testCall({number: "19185551234", minutes: 10}); minutes 0 ends the test.
    @objc func testCall(_ call: CAPPluginCall) {
        let digits = (call.getString("number") ?? "").filter(\.isNumber)
        let minutes = call.getDouble("minutes") ?? 10
        guard minutes <= 0 || digits.count >= 11 else {
            call.reject("Type the whole number with the area code.")
            return
        }
        ScamOwlShared.testNumber = digits
        ScamOwlShared.testUntil = minutes > 0 ? Date().timeIntervalSince1970 + minutes * 60 : 0
        CXCallDirectoryManager.sharedInstance.reloadExtension(withIdentifier: Self.callsExtension) { err in
            if let err = err { call.reject("iPhone couldn't load the test: \(err.localizedDescription)") }
            else { call.resolve(["until": ScamOwlShared.testUntil * 1000]) }
            // end it by itself afterwards, so the number doesn't stay labeled
            if minutes > 0 {
                DispatchQueue.main.asyncAfter(deadline: .now() + minutes * 60 + 5) {
                    if ScamOwlShared.testUntil <= Date().timeIntervalSince1970 {
                        CXCallDirectoryManager.sharedInstance.reloadExtension(withIdentifier: Self.callsExtension)
                    }
                }
            }
        }
    }

    @objc func refreshList(_ call: CAPPluginCall) {
        ScamOwlProtectPlugin.download { count in
            if let n = count { call.resolve(["listCount": n]) } else {
                call.reject("Couldn't download the scam-number list. Check the internet and try again.")
            }
        }
    }

    /// Downloads ScamOwl's scam-number list into the shared folder and tells iOS to reload call labels.
    static func download(_ done: ((Int?) -> Void)? = nil) {
        var req = URLRequest(url: ScamOwlShared.server, timeoutInterval: 30)
        req.httpMethod = "POST"
        req.setValue("text/plain;charset=utf-8", forHTTPHeaderField: "Content-Type")
        req.httpBody = Data("{\"mode\":\"numbers\",\"app\":\"ios\"}".utf8)
        URLSession.shared.dataTask(with: req) { data, _, _ in
            guard let data = data, let url = ScamOwlShared.listFile,
                  let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let list = obj["numbers"] as? [Any] else { done?(nil); return }
            try? data.write(to: url, options: .atomic)
            ScamOwlShared.defaults?.set(Date().timeIntervalSince1970, forKey: "listAt")
            CXCallDirectoryManager.sharedInstance.reloadExtension(withIdentifier: callsExtension) { _ in done?(list.count) }
        }.resume()
    }

    /// Refreshes the list when the app opens, at most every 6 hours.
    static func refreshIfOld() {
        // a finished call test: take the test label off
        if !ScamOwlShared.testNumber.isEmpty && ScamOwlShared.testUntil <= Date().timeIntervalSince1970 {
            ScamOwlShared.testNumber = ""
            CXCallDirectoryManager.sharedInstance.reloadExtension(withIdentifier: callsExtension)
        }
        let at = ScamOwlShared.defaults?.double(forKey: "listAt") ?? 0
        if Date().timeIntervalSince1970 - at > 6 * 3600 { download() }
    }
}

extension ScamOwlProtectPlugin: ASWebAuthenticationPresentationContextProviding {
    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        return self.bridge?.webView?.window ?? ASPresentationAnchor()
    }
}
