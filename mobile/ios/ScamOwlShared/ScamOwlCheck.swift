import Foundation
import JavaScriptCore

typealias CXCallDirectoryPhoneNumberValue = Int64

/// Runs ScamOwl's scam rules on the phone (the same rules as the ScamOwl app), with no internet.
/// Used by the text filter and the Share extension. The text never leaves the phone.
enum ScamOwlCheck {
    struct Result {
        let level: String       // "scam", "warn" or "safe"
        let score: Int
        let reasons: [String]
        let category: String    // for non-scam texts: "transaction", "promotion", or "" (leave it)
        /// Goes to the Junk folder: clear scams, and strong warning signs (score 7+).
        var isJunk: Bool { level == "scam" || score >= 7 }
    }

    private static let context: JSContext? = {
        guard let url = Bundle.main.url(forResource: "scamowl-rules", withExtension: "js"),
              let code = try? String(contentsOf: url, encoding: .utf8),
              let ctx = JSContext() else { return nil }
        ctx.evaluateScript(code)
        return ctx
    }()

    /// ScamOwl's known scam-number list (shared with the Call Directory), loaded once per process.
    /// Lets the text filter catch a text from a number we already know is a scammer, not just by words.
    private static let scamNumbers: Set<Int64> = {
        guard let url = ScamOwlShared.listFile, let data = try? Data(contentsOf: url),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let list = obj["numbers"] as? [Any] else { return [] }
        var s = Set<Int64>()
        for v in list {
            if let n = v as? NSNumber { s.insert(n.int64Value) }
            else if let str = v as? String {
                let digits = str.filter { $0.isNumber }
                if let n = Int64(digits) { s.insert(n) }
            }
        }
        return s
    }()

    /// Is this sender a number already on ScamOwl's scam list? (Shortcodes/names with no digits: no.)
    static func senderIsKnownScam(_ sender: String) -> Bool {
        let digits = sender.filter { $0.isNumber }
        guard digits.count >= 7, let n = Int64(digits) else { return false }
        return scamNumbers.contains(n)
    }

    static func check(sender: String, text: String) -> Result {
        // A text from a number we already know is a scammer is a scam, whatever the words say.
        if senderIsKnownScam(sender) {
            return Result(level: "scam", score: 10,
                          reasons: ["This number is on ScamOwl's scam list."], category: "")
        }
        guard let ctx = context,
              let fn = ctx.objectForKeyedSubscript("scamowlCheck"),
              let json = fn.call(withArguments: [sender, text])?.toString(),
              let data = json.data(using: .utf8),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        else { return Result(level: "safe", score: 0, reasons: [], category: "") }
        return Result(
            level: obj["level"] as? String ?? "safe",
            score: obj["score"] as? Int ?? 0,
            reasons: obj["reasons"] as? [String] ?? [],
            category: obj["category"] as? String ?? ""
        )
    }
}

/// The scam-number list, shared between the app and the Call Directory extension (App Group).
enum ScamOwlShared {
    static let group = "group.app.scamowl"
    static let server = URL(string: "https://scamsense-514006.appspot.com/")!  // ScamOwl's front door

    static var folder: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
    }
    static var listFile: URL? { folder?.appendingPathComponent("scam-numbers.json") }
    static var defaults: UserDefaults? { UserDefaults(suiteName: group) }

    /// true = block calls from listed numbers; false = only label them "Scam Likely".
    static var block: Bool {
        get { defaults?.bool(forKey: "block") ?? false }
        set { defaults?.set(newValue, forKey: "block") }
    }

    /// "Test my call protection": one number (digits with country code) that shows as
    /// "Scam Likely (TEST)" until testUntil (seconds since 1970). Always a label, never blocked,
    /// so the person can see it working.
    static var testNumber: String {
        get { defaults?.string(forKey: "testNumber") ?? "" }
        set { defaults?.set(newValue, forKey: "testNumber") }
    }
    static var testUntil: Double {
        get { defaults?.double(forKey: "testUntil") ?? 0 }
        set { defaults?.set(newValue, forKey: "testUntil") }
    }
    static var activeTest: CXCallDirectoryPhoneNumberValue? {
        guard testUntil > Date().timeIntervalSince1970 else { return nil }
        return CXCallDirectoryPhoneNumberValue(testNumber)
    }
}
