import AppKit
import WebKit

final class Studio: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, WKScriptMessageHandlerWithReply {
    private let backend = Process()
    private let output = Pipe()
    private var startupOutput = Data()
    private var serverPort: Int?
    private var window: NSWindow!
    private var browser: WKWebView!
    private var stopping = false
    private var confirmingExit = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
        configureMenu()
        let configuration = WKWebViewConfiguration()
        configuration.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "saveExport")
        browser = WKWebView(frame: .zero, configuration: configuration)
        browser.navigationDelegate = self
        browser.uiDelegate = self
        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1320, height: 850),
            styleMask: [.titled, .closable, .resizable, .miniaturizable],
            backing: .buffered, defer: false
        )
        window.isReleasedWhenClosed = false
        window.minSize = NSSize(width: 780, height: 560)
        window.title = "Archi Sirius"
        window.contentView = browser
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        browser.loadHTMLString("""
            <body style="font: 16px -apple-system; color: #213047; background: #f7f9ff;
                         display:grid;place-content:center;height:95vh">
            <h1>Archi Sirius</h1><p>Starting the local workspace…</p></body>
            """, baseURL: nil)

        backend.executableURL = Bundle.main.resourceURL!.appendingPathComponent("server.sh")
        backend.standardOutput = output
        backend.terminationHandler = { [weak self] _ in
            DispatchQueue.main.async { self?.backendStopped() }
        }
        output.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let chunk = handle.availableData
            if chunk.isEmpty { handle.readabilityHandler = nil }
            DispatchQueue.main.async { self?.readStartup(chunk) }
        }
        do { try backend.run() } catch { backendStopped() }
    }

    private func configureMenu() {
        let menu = NSMenu()
        let appMenu = NSMenu()
        let application = NSMenuItem()
        menu.addItem(application)
        application.submenu = appMenu
        appMenu.addItem(withTitle: "Quit Archi Sirius", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let file = NSMenuItem()
        menu.addItem(file)
        let fileMenu = NSMenu(title: "Файл")
        file.submenu = fileMenu
        fileMenu.addItem(withTitle: "Сохранить", action: #selector(saveCurrentProject), keyEquivalent: "s").target = self
        let edit = NSMenuItem()
        menu.addItem(edit)
        let editMenu = NSMenu(title: "Edit")
        edit.submenu = editMenu
        editMenu.addItem(withTitle: "Отменить", action: #selector(undoDiagram), keyEquivalent: "z").target = self
        editMenu.addItem(withTitle: "Повторить", action: #selector(redoDiagram), keyEquivalent: "Z").target = self
        for (title, action, key) in [
            ("Cut", "cut:", "x"),
            ("Copy", "copy:", "c"), ("Paste", "paste:", "v"), ("Select All", "selectAll:", "a")
        ] {
            editMenu.addItem(withTitle: title, action: NSSelectorFromString(action), keyEquivalent: key)
        }
        NSApp.mainMenu = menu
    }

    private func readStartup(_ chunk: Data) {
        guard serverPort == nil else { return }
        startupOutput.append(chunk)
        guard let newline = startupOutput.firstIndex(of: 10),
              let port = Int(String(decoding: startupOutput[..<newline], as: UTF8.self)),
              let url = URL(string: "http://127.0.0.1:\(port)/archistudio/workbench.html") else { return }
        serverPort = port
        browser.load(URLRequest(url: url))
    }

    private func backendStopped() {
        guard !stopping else { return }
        showStartupError()
    }

    private func showStartupError() {
        window.title = "Archi Sirius · Server stopped"
        let alert = NSAlert()
        alert.messageText = "The local workspace stopped"
        alert.informativeText = "See Library/Application Support/Archi Sirius/server.log for details."
        alert.beginSheetModal(for: window)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    @objc private func saveCurrentProject() {
        browser.evaluateJavaScript("document.getElementById('save-changes')?.click()")
    }

    @objc private func undoDiagram() {
        browser.evaluateJavaScript("window.archiSiriusUndo?.(false)")
    }

    @objc private func redoDiagram() {
        browser.evaluateJavaScript("window.archiSiriusUndo?.(true)")
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard backend.isRunning else { return .terminateNow }
        if confirmingExit { return .terminateLater }
        confirmingExit = true
        browser.evaluateJavaScript("window.archiSiriusHasUnsaved?.() ?? false") { [weak self] value, _ in
            guard let self else {
                sender.reply(toApplicationShouldTerminate: true)
                return
            }
            if value as? Bool == true {
                self.confirmExit(sender)
            } else {
                self.stopBackend(sender)
            }
        }
        return .terminateLater
    }

    private func confirmExit(_ sender: NSApplication) {
        let alert = NSAlert()
        alert.messageText = "Сохранить изменения перед выходом?"
        alert.addButton(withTitle: "Сохранить")
        alert.addButton(withTitle: "Выйти без сохранения")
        alert.addButton(withTitle: "Отмена")
        let finish: (NSApplication.ModalResponse) -> Void = { response in
            switch response {
            case .alertFirstButtonReturn:
                Task { @MainActor [weak self] in
                    guard let self else { return }
                    var reason: String?
                    do {
                        let saved = try await self.browser.callAsyncJavaScript("return await window.archiSiriusSave()",
                                                    arguments: [:], in: nil, contentWorld: .page)
                        if saved as? Bool == true {
                            self.stopBackend(sender)
                            return
                        }
                    } catch {
                        reason = error.localizedDescription
                    }
                    self.cancelExit(sender)
                    let failure = NSAlert()
                    failure.messageText = "Не удалось сохранить изменения"
                    if let reason { failure.informativeText = reason }
                    _ = await failure.beginSheetModal(for: self.window)
                }
            case .alertSecondButtonReturn:
                self.stopBackend(sender)
            default:
                self.cancelExit(sender)
            }
        }
        if window.isVisible { alert.beginSheetModal(for: window, completionHandler: finish) }
        else { finish(alert.runModal()) }
    }

    private func cancelExit(_ sender: NSApplication) {
        confirmingExit = false
        window.makeKeyAndOrderFront(nil)
        sender.reply(toApplicationShouldTerminate: false)
    }

    private func stopBackend(_ sender: NSApplication) {
        stopping = true
        if backend.isRunning { backend.terminate() }
        DispatchQueue.global().async { [backend] in
            backend.waitUntilExit()
            DispatchQueue.main.async { sender.reply(toApplicationShouldTerminate: true) }
        }
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = !parameters.allowsDirectories
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.beginSheetModal(for: window) { result in
            completionHandler(result == .OK ? panel.urls : nil)
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, let url = message.frameInfo.request.url,
              url.scheme == "http", url.host == "127.0.0.1", url.port == serverPort,
              let payload = message.body as? [String: String],
              let name = payload["name"], !name.isEmpty, name.count <= 130,
              name == (name as NSString).lastPathComponent,
              name.hasSuffix(".archisirius") || name.hasSuffix(".png"),
              let encoded = payload["data"], encoded.count <= 96 * 1024 * 1024,
              let data = Data(base64Encoded: encoded) else {
            replyHandler(nil, "Недопустимый файл экспорта.")
            return
        }
        let panel = NSSavePanel()
        panel.nameFieldStringValue = name
        panel.beginSheetModal(for: window) { result in
            guard result == .OK, let destination = panel.url else {
                replyHandler(false, nil)
                return
            }
            do {
                try data.write(to: destination, options: .atomic)
                replyHandler(true, nil)
            } catch {
                replyHandler(nil, "Не удалось сохранить файл: " + error.localizedDescription)
            }
        }
    }

    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if action.shouldPerformDownload {
            decisionHandler(.download)
        } else if let url = action.request.url, url.host == "127.0.0.1", url.port == serverPort {
            if action.targetFrame == nil { view.load(action.request) }
            decisionHandler(action.targetFrame == nil ? .cancel : .allow)
        } else if let url = action.request.url, ["https", "http"].contains(url.scheme) {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
        } else {
            decisionHandler(.allow)
        }
    }

    func webView(_ view: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ view: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        panel.beginSheetModal(for: window) { result in
            completionHandler(result == .OK ? panel.url : nil)
        }
    }
}

let application = NSApplication.shared
let studio = Studio()
application.delegate = studio
application.run()
