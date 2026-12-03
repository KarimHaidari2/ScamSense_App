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
        CAPPluginMethod(name: "refreshList", returnType: CAPPluginReturnPromise)
    ]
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
        let at = ScamOwlShared.defaults?.double(forKey: "listAt") ?? 0
        if Date().timeIntervalSince1970 - at > 6 * 3600 { download() }
    }
}
