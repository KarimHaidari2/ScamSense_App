import CallKit
import Foundation

/// iPhone call labels: incoming calls from numbers on ScamOwl's scam list show
/// "Scam Likely" or "Scam Likely (Bank scam)", or are blocked if the person chose Block in the app.
/// Short on purpose: the ringing screen cuts long labels off, and iPhone already adds
/// "Identified by ScamOwl" underneath.
/// The list is downloaded by the ScamOwl app into the shared App Group folder.
/// Turn on: Settings → Apps → Phone → Call Blocking & Identification → ScamOwl.
final class CallDirectoryHandler: CXCallDirectoryProvider {
    static let testLabel = "Scam Likely (TEST)"
    /// The kind of scam, in a few plain words. Kinds that say nothing extra get just "Scam Likely".
    static let kinds: [String: String] = [
        "fake bank": "Bank scam",
        "fake government": "Government scam",
        "impersonation": "Impersonator",
        "tech support": "Tech support scam",
        "prize or lottery": "Prize scam",
        "romance or friend": "Romance scam",
        "debt relief": "Debt scam",
        "medical or insurance": "Medical scam",
        "warranty": "Warranty scam",
        "solar or home improvement": "Home repair scam",
        "vacation or timeshare": "Timeshare scam",
        "home security": "Alarm scam",
        "fake charity": "Fake charity",
        "robocall": "Robocall",
        "silent or dropped call": "Robocall"
    ]
    static func label(for kind: String) -> String {
        if let k = kinds[kind.lowercased().trimmingCharacters(in: .whitespaces)] { return "Scam Likely (\(k))" }
        return "Scam Likely"
    }

    override func beginRequest(with context: CXCallDirectoryExtensionContext) {
        context.delegate = self
        var entries = loadList()
        let test = ScamOwlShared.activeTest.map { CXCallDirectoryPhoneNumber($0) }
        if ScamOwlShared.block {
            for e in entries where e.number != test { context.addBlockingEntry(withNextSequentialPhoneNumber: e.number) }
            // the test number is only labeled, so you can see the test work
            if let t = test { context.addIdentificationEntry(withNextSequentialPhoneNumber: t, label: CallDirectoryHandler.testLabel) }
        } else {
            if let t = test {
                entries.removeAll { $0.number == t }
                entries.append((number: t, label: CallDirectoryHandler.testLabel))
                entries.sort { $0.number < $1.number }
            }
            for e in entries { context.addIdentificationEntry(withNextSequentialPhoneNumber: e.number, label: e.label) }
        }
        context.completeRequest()
    }

    /// Numbers must be given in increasing order, as digits with the country code (15551234567).
    private func loadList() -> [(number: CXCallDirectoryPhoneNumber, label: String)] {
        guard let url = ScamOwlShared.listFile,
              let data = try? Data(contentsOf: url),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let list = obj["numbers"] as? [[String: Any]] else { return [] }
        var out: [CXCallDirectoryPhoneNumber: String] = [:]
        for x in list {
            let digits = (x["n"] as? String ?? "").filter(\.isNumber)
            guard let n = CXCallDirectoryPhoneNumber(digits), digits.count >= 8 else { continue }
            out[n] = CallDirectoryHandler.label(for: x["k"] as? String ?? "")
        }
        return out.keys.sorted().map { (number: $0, label: out[$0]!) }
    }
}

extension CallDirectoryHandler: CXCallDirectoryExtensionContextDelegate {
    func requestFailed(for extensionContext: CXCallDirectoryExtensionContext, withError error: Error) {}
}
