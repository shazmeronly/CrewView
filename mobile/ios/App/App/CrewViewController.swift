import UIKit
import WebKit
import UniformTypeIdentifiers
import Capacitor

final class CrewViewController: CAPBridgeViewController {
    private let files = CrewFiles()
    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        files.host = self
#if DEBUG
        webView?.configuration.userContentController.addUserScript(WKUserScript(
            source: "window.crewDebugBuild=true", injectionTime: .atDocumentStart, forMainFrameOnly: true))
#endif
        webView?.configuration.userContentController.addScriptMessageHandler(
            files, contentWorld: .page, name: "crewFiles")
        webView?.scrollView.keyboardDismissMode = .interactive
        webView?.scrollView.contentInsetAdjustmentBehavior = .never
    }
}

// Only the bundled main frame may call this bridge. No caller-supplied paths.
private final class CrewFiles: NSObject, WKScriptMessageHandlerWithReply, UIDocumentPickerDelegate {
    weak var host: UIViewController?
    typealias Reply = (Any?, String?) -> Void
    private var pending: Reply?
    private var restoring = false
    private let io = DispatchQueue(label: "com.shazmeronly.crewview.files")
    private let limit = 32 * 1024 * 1024
    private let fm = FileManager.default

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler reply: @escaping Reply) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, origin.protocol == "capacitor", origin.host == "localhost",
              let args = message.body as? [String: String], let action = args["action"] else {
            reply(nil, "Invalid CrewView request."); return
        }
        switch action {
        case "load", "save", "erase":
            io.async {
                do {
                    let root = try self.fm.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                               appropriateFor: nil, create: true)
                    let file = root.appendingPathComponent("crewview-v1.json")
                    var result = ""
                    if action == "erase" {
                        if self.fm.fileExists(atPath: file.path) { try self.fm.removeItem(at: file) }
                    } else if action == "save" {
                        guard let text = args["text"], text.utf8.count <= self.limit else {
                            throw CocoaError(.fileWriteOutOfSpace)
                        }
                        let data = Data(text.utf8)
                        try data.write(to: file, options: [.atomic, .completeFileProtection])
                        guard try Data(contentsOf: file) == data else { throw CocoaError(.fileReadCorruptFile) }
                    } else if self.fm.fileExists(atPath: file.path) {
                        result = try String(contentsOf: file, encoding: .utf8)
                        if result.isEmpty { throw CocoaError(.fileReadCorruptFile) }
                    }
                    let saved = result
                    DispatchQueue.main.async { reply(saved, nil) }
                } catch { DispatchQueue.main.async { reply(nil, error.localizedDescription) } }
            }
        case "pdf", "restore":
            guard let host = host, host.presentedViewController == nil, pending == nil else {
                reply(nil, "Close the current sheet and retry."); return
            }
            restoring = action == "restore"
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: restoring ? [.json] : [.pdf], asCopy: true)
            picker.allowsMultipleSelection = !restoring
            picker.delegate = self
            pending = reply
            host.present(picker, animated: true)
        case "share", "backup":
            guard let host = host, host.presentedViewController == nil,
                  let text = args["text"] else { reply(nil, "Unable to open sharing."); return }
            let backup = action == "backup"
            let bytes: Data? = backup ? Data(text.utf8) : Data(base64Encoded: text)
            guard let data = bytes, !data.isEmpty else { reply(nil, "Empty export."); return }
            let folder = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            let url = folder.appendingPathComponent(backup ? "CrewView-Backup.json" : "CrewView-Roster.pdf")
            do {
                try fm.createDirectory(at: folder, withIntermediateDirectories: true)
                try data.write(to: url, options: [.atomic, .completeFileProtection])
                let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
                sheet.popoverPresentationController?.sourceView = host.view
                sheet.popoverPresentationController?.sourceRect = CGRect(x: host.view.bounds.midX,
                    y: host.view.bounds.midY, width: 1, height: 1)
                sheet.completionWithItemsHandler = { _, completed, _, error in
                    try? FileManager.default.removeItem(at: folder)
                    reply(completed, error?.localizedDescription)
                }
                host.present(sheet, animated: true)
            } catch { try? fm.removeItem(at: folder); reply(nil, error.localizedDescription) }
#if DEBUG
        case "demo":
            reply("JVBERi0xLjMKJZOMi54gUmVwb3J0TGFiIEdlbmVyYXRlZCBQREYgZG9jdW1lbnQgKG9wZW5zb3VyY2UpCjEgMCBvYmoKPDwKL0YxIDIgMCBSCj4+CmVuZG9iagoyIDAgb2JqCjw8Ci9CYXNlRm9udCAvSGVsdmV0aWNhIC9FbmNvZGluZyAvV2luQW5zaUVuY29kaW5nIC9OYW1lIC9GMSAvU3VidHlwZSAvVHlwZTEgL1R5cGUgL0ZvbnQKPj4KZW5kb2JqCjMgMCBvYmoKPDwKL0NvbnRlbnRzIDcgMCBSIC9NZWRpYUJveCBbIDAgMCAxMDAwIDcwMCBdIC9QYXJlbnQgNiAwIFIgL1Jlc291cmNlcyA8PAovRm9udCAxIDAgUiAvUHJvY1NldCBbIC9QREYgL1RleHQgL0ltYWdlQiAvSW1hZ2VDIC9JbWFnZUkgXQo+PiAvUm90YXRlIDAgL1RyYW5zIDw8Cgo+PiAKICAvVHlwZSAvUGFnZQo+PgplbmRvYmoKNCAwIG9iago8PAovUGFnZU1vZGUgL1VzZU5vbmUgL1BhZ2VzIDYgMCBSIC9UeXBlIC9DYXRhbG9nCj4+CmVuZG9iago1IDAgb2JqCjw8Ci9BdXRob3IgKGFub255bW91cykgL0NyZWF0aW9uRGF0ZSAoRDoyMDAwMDEwMTAwMDAwMCswMCcwMCcpIC9DcmVhdG9yIChhbm9ueW1vdXMpIC9LZXl3b3JkcyAoKSAvTW9kRGF0ZSAoRDoyMDAwMDEwMTAwMDAwMCswMCcwMCcpIC9Qcm9kdWNlciAoUmVwb3J0TGFiIFBERiBMaWJyYXJ5IC0gXChvcGVuc291cmNlXCkpIAogIC9TdWJqZWN0ICh1bnNwZWNpZmllZCkgL1RpdGxlICh1bnRpdGxlZCkgL1RyYXBwZWQgL0ZhbHNlCj4+CmVuZG9iago2IDAgb2JqCjw8Ci9Db3VudCAxIC9LaWRzIFsgMyAwIFIgXSAvVHlwZSAvUGFnZXMKPj4KZW5kb2JqCjcgMCBvYmoKPDwKL0ZpbHRlciBbIC9BU0NJSTg1RGVjb2RlIC9GbGF0ZURlY29kZSBdIC9MZW5ndGggMzE2Cj4+CnN0cmVhbQpHYXNiVjV0Xzs3JjtCVE8oJTgoZmxWJzMuZ0hBMEA8Kl9wYjRGISpyNFVDQEdOPGZLc2ZsViFGZmw5WS1PUSJDK11KajdxPTwuJ0AlR1dwSihDWD5gSGEnKVVcLldSOWwwP0dvVlYqL1lcUGw8L2VkdSlHTWYmKE1Xcm9mXDdzIi9CVCYuL3A6RElGRGhdUFM0OT1RcGpYJDhxKmtaPWI5alBiUF8hXW9lRFd0blxxUjowJXViZ0kqOm9pNC5LZmNJUXRvJiNURzlfVSNyXGAnMylKckIxZ0o8Z0tjLykiaSdTP1JiWGxZSUVlUGtyIkEvZDVwW1slPmowX0MwNkhrc0ZhW0xAOjksT2cvNmltQSouOm5JJD45RjQtbklGQ1QtT0Bha0BxN08qYy5mT3VbOzlSWnVWOVg3aH4+ZW5kc3RyZWFtCmVuZG9iagp4cmVmCjAgOAowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwNjEgMDAwMDAgbiAKMDAwMDAwMDA5MiAwMDAwMCBuIAowMDAwMDAwMTk5IDAwMDAwIG4gCjAwMDAwMDAzOTMgMDAwMDAgbiAKMDAwMDAwMDQ2MSAwMDAwMCBuIAowMDAwMDAwNzIyIDAwMDAwIG4gCjAwMDAwMDA3ODEgMDAwMDAgbiAKdHJhaWxlcgo8PAovSUQgCls8MWMxNzgxOThmYmRmYTUxYjI1OTk1ZDg5ZDQxMDIwNDM+PDFjMTc4MTk4ZmJkZmE1MWIyNTk5NWQ4OWQ0MTAyMDQzPl0KJSBSZXBvcnRMYWIgZ2VuZXJhdGVkIFBERiBkb2N1bWVudCAtLSBkaWdlc3QgKG9wZW5zb3VyY2UpCgovSW5mbyA1IDAgUgovUm9vdCA0IDAgUgovU2l6ZSA4Cj4+CnN0YXJ0eHJlZgoxMTg3CiUlRU9GCg==", nil)
#endif
        default: reply(nil, "Unsupported action.")
        }
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        let reply = pending
        pending = nil
        reply?([], nil)
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let reply = pending else { return }
        pending = nil
        let json = restoring
        io.async {
            var remaining = self.limit
            do {
                let files = try urls.map { url -> [String: String] in
                    let scoped = url.startAccessingSecurityScopedResource()
                    defer { if scoped { url.stopAccessingSecurityScopedResource() } }
                    let data = try Data(contentsOf: url, options: .mappedIfSafe)
                    remaining -= data.count
                    guard !data.isEmpty, remaining >= 0 else { throw CocoaError(.fileReadTooLarge) }
                    if json {
                        guard let text = String(data: data, encoding: .utf8) else { throw CocoaError(.fileReadCorruptFile) }
                        return ["text": text]
                    }
                    guard data.prefix(1024).range(of: Data("%PDF-".utf8)) != nil else {
                        throw CocoaError(.fileReadCorruptFile)
                    }
                    return ["name": url.lastPathComponent, "base64": data.base64EncodedString()]
                }
                DispatchQueue.main.async { reply(files, nil) }
            } catch {
                DispatchQueue.main.async { reply(nil, "Choose readable files totalling up to 32 MB. " + error.localizedDescription) }
            }
        }
    }
}
