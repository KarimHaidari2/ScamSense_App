import UIKit
import UniformTypeIdentifiers

/// Share → ScamOwl: check any text, email or link from any app (Messages, Mail, Safari, WhatsApp...).
/// The check runs on the phone with ScamOwl's scam rules and shows the answer right away.
final class ShareViewController: UIViewController {
    private let stack = UIStackView()
    private let title_ = UILabel()
    private let body = UILabel()

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.06, green: 0.10, blue: 0.20, alpha: 1)
        stack.axis = .vertical
        stack.spacing = 16
        stack.translatesAutoresizingMaskIntoConstraints = false
        title_.font = .systemFont(ofSize: 28, weight: .bold)
        title_.textColor = .white
        title_.numberOfLines = 0
        body.font = .preferredFont(forTextStyle: .title3)
        body.textColor = UIColor(white: 0.88, alpha: 1)
        body.numberOfLines = 0
        let done = UIButton(type: .system)
        done.setTitle("Done", for: .normal)
        done.titleLabel?.font = .systemFont(ofSize: 22, weight: .bold)
        done.backgroundColor = UIColor(red: 0.24, green: 0.81, blue: 0.56, alpha: 1)
        done.setTitleColor(UIColor(red: 0.04, green: 0.07, blue: 0.13, alpha: 1), for: .normal)
        done.layer.cornerRadius = 14
        done.heightAnchor.constraint(equalToConstant: 56).isActive = true
        done.addTarget(self, action: #selector(close), for: .touchUpInside)
        [title_, body, done].forEach(stack.addArrangedSubview)
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 24),
            stack.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -24),
            stack.centerYAnchor.constraint(equalTo: view.centerYAnchor)
        ])
        title_.text = "🦉 Checking…"
        loadSharedText { [weak self] text in self?.show(text) }
    }

    private func show(_ text: String) {
        guard !text.isEmpty else {
            title_.text = "Nothing to check"
            body.text = "Share a message, an email or a link to ScamOwl."
            return
        }
        let r = ScamOwlCheck.check(sender: "", text: text)
        switch r.level {
        case "scam":
            title_.text = "🛑 This looks like a scam"
        case "warn":
            title_.text = "⚠️ Be careful"
        default:
            title_.text = "✅ No scam signs found"
        }
        body.text = r.reasons.isEmpty
            ? "ScamOwl found no warning signs. If someone asks for money, codes or gift cards, stop and ask someone you trust."
            : r.reasons.map { "• " + $0 }.joined(separator: "\n\n") + "\n\nDon't click links, call back, or send money. Open the ScamOwl app for more help."
    }

    private func loadSharedText(_ done: @escaping (String) -> Void) {
        let items = (extensionContext?.inputItems as? [NSExtensionItem]) ?? []
        let providers = items.flatMap { $0.attachments ?? [] }
        let group = DispatchGroup()
        var parts: [String] = items.compactMap { $0.attributedContentText?.string }
        for p in providers {
            for type in [UTType.plainText, UTType.url] where p.hasItemConformingToTypeIdentifier(type.identifier) {
                group.enter()
                p.loadItem(forTypeIdentifier: type.identifier) { item, _ in
                    if let s = item as? String { parts.append(s) }
                    if let u = item as? URL { parts.append(u.absoluteString) }
                    group.leave()
                }
                break
            }
        }
        group.notify(queue: .main) { done(Array(Set(parts)).joined(separator: "\n")) }
    }

    @objc private func close() {
        extensionContext?.completeRequest(returningItems: nil)
    }
}
