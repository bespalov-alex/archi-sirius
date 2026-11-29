import AppKit
import WebKit

private struct InterfaceProfile: Decodable {
    static let key = "archi-sirius.interface"
    let theme: String
    let toolboxOpacity: Int

    static func read(_ value: String?) -> InterfaceProfile? {
        guard let value, let profile = try? JSONDecoder().decode(Self.self, from: Data(value.utf8)),
              ["light", "dark"].contains(profile.theme), (10...100).contains(profile.toolboxOpacity) else { return nil }
        return profile
    }
}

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
        configuration.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "preferences")
        configuration.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "chooseFont")
        let preferences = UserDefaults.standard.dictionary(forKey: "studio.workspace") as? [String:String] ?? [:]
        let dark = InterfaceProfile.read(preferences[InterfaceProfile.key])?.theme == "dark"
        NSApp.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
        if let data = try? JSONEncoder().encode(preferences), let json = String(data: data, encoding: .utf8) {
            let script = "if(location.hostname==='127.0.0.1'){for(const [k,v] of Object.entries(" + json + "))localStorage.setItem(k,v)}"
            configuration.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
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
            <body style="font: 16px -apple-system; color-scheme: \(dark ? "dark" : "light"); color: CanvasText; background: Canvas;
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
        let settings = appMenu.addItem(withTitle: "Settings…", action: #selector(command(_:)), keyEquivalent: ",")
        settings.target = self
        settings.representedObject = "settings"
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Quit Archi Sirius", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        if let resource = Bundle.main.resourceURL?.appendingPathComponent("server/BOOT-INF/classes/static/archistudio/menus.json"),
           let data = try? Data(contentsOf: resource),
           let groups = try? JSONDecoder().decode([String: [[String]]].self, from: data) {
            for title in ["File", "Edit", "Project", "View", "Window"] {
                let root = NSMenuItem()
                let submenu = NSMenu(title: title)
                menu.addItem(root)
                root.submenu = submenu
                for entry in groups[title] ?? [] {
                    if entry.isEmpty { submenu.addItem(.separator()); continue }
                    let key = entry.count > 2 ? entry[2] : ""
                    let item = submenu.addItem(withTitle: entry[0], action: #selector(command(_:)), keyEquivalent: key.lowercased())
                    if key != key.lowercased() { item.keyEquivalentModifierMask = [.command, .shift] }
                    item.toolTip = entry[0]
                    item.representedObject = entry[1]
                    item.target = self
                }
            }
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

    @objc private func command(_ item: NSMenuItem) {
        guard let command = item.representedObject as? String else { return }
        if ["copy", "cut", "paste"].contains(command) {
            browser.evaluateJavaScript("!!document.activeElement?.closest('input,textarea,[contenteditable=true]')") { [weak self] value, _ in
                if value as? Bool == true {
                    NSApp.sendAction(NSSelectorFromString(command + ":"), to: nil, from: item)
                } else {
                    Task { @MainActor in
                        _ = try? await self?.browser.callAsyncJavaScript("await window.studioCommand?.(command);return true", arguments: ["command": command], in: nil, contentWorld: .page)
                    }
                }
            }
            return
        }
        Task { @MainActor in
            _ = try? await browser.callAsyncJavaScript("await window.studioCommand?.(command);return true", arguments: ["command": command], in: nil, contentWorld: .page)
        }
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
        alert.messageText = "Save changes before quitting?"
        alert.addButton(withTitle: "Save")
        alert.addButton(withTitle: "Quit without saving")
        alert.addButton(withTitle: "Cancel")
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
                    failure.messageText = "Could not save changes"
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

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "Continue")
        alert.addButton(withTitle: "Cancel")
        alert.beginSheetModal(for: window) { response in completionHandler(response == .alertFirstButtonReturn) }
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = !parameters.allowsDirectories
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.beginSheetModal(for: window) { result in
            if result == .OK, let path = panel.url?.path {
                Task { @MainActor in
                    _ = try? await webView.callAsyncJavaScript("window.studioPickedPath = path;return true", arguments: ["path": path], in: nil, contentWorld: .page)
                    completionHandler(panel.urls)
                }
            } else { completionHandler(nil) }
        }
    }

    @objc private func acceptFont() { NSApp.stopModal(withCode: .OK) }
    @objc private func cancelFont() { NSApp.stopModal(withCode: .cancel) }

    private func chooseFont(_ payload: [String:String]) -> [String:Any]? {
        let manager = NSFontManager.shared
        let family = payload["family"] ?? "system"
        let size = CGFloat(Double(payload["size"] ?? "") ?? 13)
        var traits: NSFontTraitMask = []
        if payload["bold"] == "true" { traits.insert(.boldFontMask) }
        if payload["italic"] == "true" { traits.insert(.italicFontMask) }
        let families = ["sans":"Arial", "serif":"Georgia", "mono":"Menlo"]
        let base = manager.font(withFamily: families[family] ?? family, traits: traits, weight: 5, size: size)
            ?? manager.convert(NSFont.systemFont(ofSize: size), toHaveTrait: traits)
        manager.setSelectedFont(base, isMultiple: false)
        let panel = NSFontPanel.shared
        panel.setPanelFont(base, isMultiple: false)
        let cancel = NSButton(title: "Cancel", target: self, action: #selector(cancelFont))
        let apply = NSButton(title: "Choose", target: self, action: #selector(acceptFont))
        let buttons = NSStackView(views: [cancel, apply])
        buttons.frame = NSRect(x: 0, y: 0, width: 190, height: 32)
        panel.accessoryView = buttons
        let observer = NotificationCenter.default.addObserver(forName: NSWindow.willCloseNotification, object: panel, queue: .main) { _ in
            NSApp.stopModal(withCode: .cancel)
        }
        defer {
            NotificationCenter.default.removeObserver(observer)
            panel.orderOut(nil)
            panel.accessoryView = nil
        }
        guard NSApp.runModal(for: panel) == .OK else { return nil }
        let font = panel.convert(base)
        let chosenTraits = manager.traits(of: font)
        return ["font":font.familyName ?? font.fontName, "size":min(64,max(8,Int(font.pointSize.rounded()))),
                "bold":chosenTraits.contains(.boldFontMask), "italic":chosenTraits.contains(.italicFontMask)]
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, let url = message.frameInfo.request.url,
              url.scheme == "http", url.host == "127.0.0.1", url.port == serverPort,
              let payload = message.body as? [String: String] else {
            replyHandler(nil, "Invalid request.")
            return
        }
        if message.name == "chooseFont" {
            replyHandler(chooseFont(payload), nil)
            return
        }
        if message.name == "preferences" {
            guard let key = payload["key"], key.count <= 200, let value = payload["value"], value.utf8.count <= 65536,
                  key == InterfaceProfile.key || key.hasPrefix("archi-sirius.recent-tools.") || key == "studio.panel-layout.v1" || key.hasPrefix("archi-sirius.colors.") || key.hasPrefix("archi-sirius.path.") || key.hasPrefix("archi-sirius.closed.") || key.hasPrefix("archi-sirius.views.") || key == "archi-sirius.open-projects" || key == "archi-sirius.project" || key == "archi-sirius.track-selection" else {
                replyHandler(nil, "Invalid preference.")
                return
            }
            if key == InterfaceProfile.key {
                guard let profile = InterfaceProfile.read(value) else { replyHandler(nil, "Invalid interface settings."); return }
                NSApp.appearance = NSAppearance(named: profile.theme == "dark" ? .darkAqua : .aqua)
            }
            var stored = UserDefaults.standard.dictionary(forKey: "studio.workspace") as? [String:String] ?? [:]
            stored[key] = value
            UserDefaults.standard.set(stored, forKey: "studio.workspace")
            replyHandler(true,nil)
            return
        }
        guard
              let name = payload["name"], !name.isEmpty, name.count <= 130,
              name == (name as NSString).lastPathComponent,
              ["archisirius", "png", "xml", "drawio", "txt", "docx", "pdf", "csv", "html", "archiproject"].contains((name as NSString).pathExtension),
              let encoded = payload["data"], encoded.count <= 96 * 1024 * 1024,
              let data = Data(base64Encoded: encoded) else {
            replyHandler(nil, "Invalid export file.")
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
                replyHandler(destination.path, nil)
            } catch {
                replyHandler(nil, "Could not save the file: " + error.localizedDescription)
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
