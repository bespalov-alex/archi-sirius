import AppKit
import WebKit

private struct InterfaceProfile: Decodable {
    static let key = "archi-sirius.interface"
    let language: String?
    let theme: String
    let toolboxOpacity: Int

    static func read(_ value: String?) -> InterfaceProfile? {
        guard let value, let profile = try? JSONDecoder().decode(Self.self, from: Data(value.utf8)),
              ["light", "dark"].contains(profile.theme), (10...100).contains(profile.toolboxOpacity) else { return nil }
        return profile
    }
}

private var currentLanguage = ""
private var interfaceMessages = [String:String]()
private func loadLanguage(_ requested: String?) {
    let code = requested == "ru" ? "ru" : "en"
    guard currentLanguage != code else { return }
    let path = "server/BOOT-INF/classes/static/archistudio/locales/" + code + ".json"
    if let url = Bundle.main.resourceURL?.appendingPathComponent(path),
       let data = try? Data(contentsOf: url),
       let catalog = try? JSONDecoder().decode([String:String].self, from: data) {
        interfaceMessages = catalog
        currentLanguage = code
    }
}
private func L(_ key: String) -> String { interfaceMessages[key] ?? key }

final class Studio: NSObject, NSMenuItemValidation, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, WKScriptMessageHandlerWithReply {
    private var projectSource = "none"
    private var projectLocations = [String:URL]()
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

        let configuration = WKWebViewConfiguration()
        configuration.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "projectDirectory")
        configuration.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "previewAttachment")
        configuration.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "copyPNG")
        configuration.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "saveExport")
        configuration.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "preferences")
        configuration.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "projectMenu")
        configuration.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "chooseFont")
        let preferences = UserDefaults.standard.dictionary(forKey: "studio.workspace") as? [String:String] ?? [:]
        loadLanguage(InterfaceProfile.read(preferences[InterfaceProfile.key])?.language)
        configureMenu()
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
        window.title = L("archi.sirius")
        window.contentView = browser
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        browser.loadHTMLString("""
            <body style="font: 16px -apple-system; color-scheme: \(dark ? "dark" : "light"); color: CanvasText; background: Canvas;
                         display:grid;place-content:center;height:95vh">
            <h1>Archi Sirius</h1><p>\(L("starting.the.local.workspace"))</p></body>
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
        let settings = appMenu.addItem(withTitle: L("menu.settings"), action: #selector(command(_:)), keyEquivalent: ",")
        settings.target = self
        settings.representedObject = "settings"
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: L("quit.archi.sirius"), action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        if let resource = Bundle.main.resourceURL?.appendingPathComponent("server/BOOT-INF/classes/static/archistudio/menus.json"),
           let data = try? Data(contentsOf: resource),
           let groups = try? JSONDecoder().decode([String: [[String]]].self, from: data) {
            func populate(_ title: String, _ submenu: NSMenu) {
                for entry in groups[title] ?? [] {
                    if entry.isEmpty { submenu.addItem(.separator()); continue }
                    if entry[1].hasPrefix("@") {
                        let child = NSMenu(title: L(entry[0]))
                        let parent = submenu.addItem(withTitle: L(entry[0]), action: nil, keyEquivalent: "")
                        parent.submenu = child
                        populate(String(entry[1].dropFirst()), child)
                        continue
                    }
                    let key = entry.count > 2 ? entry[2] : ""
                    let item = submenu.addItem(withTitle: L(entry[0]), action: #selector(command(_:)), keyEquivalent: key.lowercased())
                    if key != key.lowercased() { item.keyEquivalentModifierMask = [.command, .shift] }
                    item.toolTip = L(entry[0])
                    item.representedObject = entry[1]
                    item.target = self
                }
            }
            for title in ["Project", "Edit", "Library", "Analytics", "Window"] {
                let root = NSMenuItem()
                let submenu = NSMenu(title: L(title == "Project" ? "space.space" : title.lowercased()))
                menu.addItem(root)
                root.submenu = submenu
                populate(title, submenu)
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
        window.title = L("archi.sirius.server.stopped")
        let alert = NSAlert()
        alert.messageText = L("the.local.workspace.stopped")
        alert.informativeText = L("see.library.application.support.archi.sirius.server.log.for.details")
        alert.beginSheetModal(for: window)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func validateMenuItem(_ item: NSMenuItem) -> Bool {
        switch item.representedObject as? String {
        case "vault-properties", "vault-save", "reload-project": return projectSource == "vault"
        case "upload-project": return projectSource == "file"
        case "file-save", "export-project-zip", "save-project", "close-project": return projectSource != "none"
        default: return true
        }
    }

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
        alert.messageText = L("save.changes.before.quitting")
        alert.addButton(withTitle: L("save"))
        alert.addButton(withTitle: L("quit.without.saving"))
        alert.addButton(withTitle: L("cancel"))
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
                    failure.messageText = L("could.not.save.changes")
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
        alert.addButton(withTitle: L("continue"))
        alert.addButton(withTitle: L("cancel"))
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
        let cancel = NSButton(title: L("cancel"), target: self, action: #selector(cancelFont))
        let apply = NSButton(title: L("choose"), target: self, action: #selector(acceptFont))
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

    private func projectDirectory(_ payload: [String:String], reply: @escaping (Any?, String?) -> Void) {
        let fm = FileManager.default
        func invalid(_ text: String) -> NSError {
            NSError(domain: "ProjectDirectory", code: 1, userInfo: [NSLocalizedDescriptionKey: text])
        }
        func object(_ text: String) throws -> [String:Any] {
            guard let value = try JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String:Any],
                  value["format"] as? String == "archi-sirius-space", value["version"] as? Int == 1 else { throw invalid(L("invalid.project.manifest")) }
            return value
        }
        func file(_ path: String, in root: URL) throws -> URL {
            let parts = path.components(separatedBy: "/")
            guard path.lowercased() != "space.json",
                  parts.contains("attachments") || path.hasSuffix(".md") || path.hasSuffix(".json"),
                  parts.allSatisfy({ !$0.isEmpty && $0 != "." && $0 != ".." && !$0.contains("\\") && !$0.contains(":") }) else {
                throw invalid(L("invalid.project.path") + path)
            }
            var url = root
            for part in parts {
                url.appendPathComponent(part)
                if (try? fm.destinationOfSymbolicLink(atPath: url.path)) != nil { throw invalid(L("symbolic.link.in.project.path") + path) }
            }
            return url
        }
        if payload["action"] == "choose" {
            let panel = NSOpenPanel()
            panel.canChooseDirectories = true
            panel.canChooseFiles = false
            panel.canCreateDirectories = true
            panel.message = L("select.a.folder.for.the.local.working.copy")
            panel.beginSheetModal(for: window) { result in
                guard result == .OK, let folder = panel.url else { reply(false,nil); return }
                do {
                    let names = try fm.contentsOfDirectory(atPath: folder.path)
                    guard !names.contains(where: { $0 == "space.json" }) else { throw invalid(L("this.folder.already.contains.a.project")) }
                    let token = UUID().uuidString
                    self.projectLocations[token] = folder.appendingPathComponent("space.json")
                    reply(["token":token],nil)
                } catch { reply(nil,error.localizedDescription) }
            }
            return
        }
        if payload["action"] == "open" {
            let panel = NSOpenPanel()
            panel.canChooseDirectories = true
            panel.allowedFileTypes = ["json"]
            panel.beginSheetModal(for: window) { result in
                guard result == .OK, var url = panel.url else { reply(false,nil); return }
                do {
                    if url.hasDirectoryPath {
                        let manifests = try fm.contentsOfDirectory(at: url, includingPropertiesForKeys: nil).filter { $0.lastPathComponent == "space.json" }
                        guard manifests.count == 1 else { throw invalid(L("choose.a.folder.with.one.project.manifest")) }
                        url = manifests[0]
                    }
                    let text = try String(contentsOf: url, encoding: .utf8)
                    let manifest = try object(text)
                    var files = [String:String]()
                    var total = text.utf8.count
                    for ref in manifest["files"] as? [[String:Any]] ?? [] {
                        guard let path = ref["path"] as? String else { throw invalid(L("missing.project.path")) }
                        let target = try file(path, in: url.deletingLastPathComponent())
                        guard fm.fileExists(atPath: target.path) else { continue }
                        let size = try target.resourceValues(forKeys: [.fileSizeKey,.isRegularFileKey])
                        total += size.fileSize ?? 0
                        guard size.isRegularFile == true, total <= 128*1024*1024 else { throw invalid(L("invalid.or.oversized.project.file") + path) }
                        files[path] = ref["role"] as? String == "file" ? try Data(contentsOf: target).base64EncodedString() : try String(contentsOf: target, encoding: .utf8)
                    }
                    let token = UUID().uuidString
                    self.projectLocations[token] = url
                    reply(["name":url.lastPathComponent,"manifest":text,"files":files,"token":token],nil)
                } catch { reply(nil,error.localizedDescription) }
            }
            return
        }
        guard payload["action"] == "save", let name = payload["name"], name == (name as NSString).lastPathComponent,
              name == "space.json", let manifest = payload["manifest"], let encoded = payload["files"],
              let entries = try? JSONDecoder().decode([String:String].self, from: Data(encoded.utf8)) else { reply(nil,L("invalid.project.data")); return }
        let panel = NSSavePanel()
        panel.allowedFileTypes = ["json"]
        panel.nameFieldStringValue = name
        panel.message = L("choose.a.project.folder.models.and.documents.are.saved.beside")
        func save(to url: URL) {
            let root = url.deletingLastPathComponent()
            var replaced = [URL:Data](), removed = [URL:Data](), created = [URL]()
            func pruneEmptyParents(_ files: [URL]) throws {
                var directories = Set<URL>()
                for target in files {
                    var parent = target.deletingLastPathComponent()
                    while parent.path != root.path && parent.path != "/" {
                        directories.insert(parent)
                        parent.deleteLastPathComponent()
                    }
                }
                for dir in directories.sorted(by: { $0.path.count > $1.path.count }) {
                    if rmdir(dir.path) != 0 && errno != ENOTEMPTY && errno != ENOENT && errno != EEXIST {
                        throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno))
                    }
                }
            }
            do {
                let next = try object(manifest)
                let records = next["files"] as? [[String:Any]] ?? []
                let refs = Set(records.compactMap { $0["path"] as? String })
                guard Set(entries.keys).isSubset(of: refs) else { throw invalid(L("undeclared.project.file")) }
                var owned = Set<String>(), obsolete = [URL]()
                func removeMoved(_ targets: [URL]) throws {
                    for target in targets where fm.fileExists(atPath: target.path) {
                        guard try target.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile == true else {
                            throw invalid(L("invalid.project.path") + target.path)
                        }
                        let data = try Data(contentsOf: target)
                        try fm.removeItem(at: target)
                        removed[target] = data
                    }
                    try pruneEmptyParents(targets)
                }
                if fm.fileExists(atPath: url.path) {
                    let previous = try object(String(contentsOf: url, encoding: .utf8))
                    guard let id = next["project"] as? String, previous["project"] as? String == id else { throw invalid(L("choose.a.separate.folder.for.this.project")) }
                    func key(_ ref: [String:Any]) -> [String] {
                        [ref["space"] as? String ?? "", ref["role"] as? String ?? "", ref["id"] as? String ?? ""]
                    }
                    var destinations = [[String]:String]()
                    for ref in records { destinations[key(ref)] = ref["path"] as? String }
                    for ref in previous["files"] as? [[String:Any]] ?? [] {
                        guard let path = ref["path"] as? String else { throw invalid(L("missing.project.path")) }
                        owned.insert(path)
                        guard !refs.contains(path), let destination = destinations[key(ref)], entries[destination] != nil else { continue }
                        let target = try file(path, in: root)
                        if path.caseInsensitiveCompare(destination) == .orderedSame {
                            try removeMoved([target])
                        } else { obsolete.append(target) }
                    }
                }
                let binary = Set((next["files"] as? [[String:Any]] ?? []).filter { $0["role"] as? String == "file" }.compactMap { $0["path"] as? String })
                for (path,text) in entries {
                    let target = try file(path, in: root)
                    if fm.fileExists(atPath: target.path) {
                        guard owned.contains(path) else { throw invalid(L("a.file.outside.this.project.already.exists.at") + path) }
                        replaced[target] = try Data(contentsOf: target)
                    } else { created.append(target) }
                    try fm.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
                    guard let data = binary.contains(path) ? Data(base64Encoded: text) : Data(text.utf8) else { throw invalid(L("invalid.project.data")) }
                    try data.write(to: target, options: .atomic)
                }
                try removeMoved(obsolete)
                try Data(manifest.utf8).write(to: url, options: .atomic)
                let token = payload["token"].flatMap { self.projectLocations[$0] == url ? $0 : nil } ?? UUID().uuidString
                self.projectLocations[token] = url
                reply(["name":url.lastPathComponent,"token":token],nil)
            } catch {
                for target in created { try? fm.removeItem(at: target) }
                try? pruneEmptyParents(created)
                for (target,data) in replaced.merging(removed, uniquingKeysWith: { _, old in old }) {
                    try? fm.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
                    try? data.write(to: target, options: .atomic)
                }
                reply(nil,error.localizedDescription)
            }
        }
        if let token = payload["token"], let url = projectLocations[token] { save(to: url); return }
        panel.beginSheetModal(for: window) { result in
            guard result == .OK, let url = panel.url else { reply(false,nil); return }
            save(to: url)
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, let url = message.frameInfo.request.url,
              url.scheme == "http", url.host == "127.0.0.1", url.port == serverPort,
              let payload = message.body as? [String: String] else {
            replyHandler(nil, L("invalid.request"))
            return
        }
        if message.name == "projectMenu", let source = payload["source"], ["none", "file", "vault"].contains(source) {
            projectSource = source
            replyHandler(true, nil)
            return
        }
        if message.name == "previewAttachment" {
            guard let name = payload["name"], !name.isEmpty, name != ".", name != "..", name == (name as NSString).lastPathComponent,
                  let raw = payload["data"], raw.count <= 40 * 1024 * 1024, let data = Data(base64Encoded: raw) else {
                replyHandler(nil, L("invalid.request")); return
            }
            let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            do {
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                let file = folder.appendingPathComponent(name)
                try data.write(to: file, options: .atomic)
                let preview = Process()
                preview.executableURL = URL(fileURLWithPath: "/usr/bin/qlmanage")
                preview.arguments = ["-p", file.path]
                preview.standardOutput = FileHandle.nullDevice
                preview.terminationHandler = { _ in try? FileManager.default.removeItem(at: folder) }
                try preview.run()
                replyHandler(true, nil)
            } catch {
                try? FileManager.default.removeItem(at: folder)
                replyHandler(nil, error.localizedDescription)
            }
            return
        }
        if message.name == "copyPNG" {
            guard let raw = payload["data"], let data = Data(base64Encoded: raw),
                  data.starts(with: [137, 80, 78, 71, 13, 10, 26, 10]) else {
                replyHandler(nil, L("clipboard.png.unavailable"))
                return
            }
            let item = NSPasteboardItem()
            item.setData(data, forType: .png)
            NSPasteboard.general.clearContents()
            let copied = NSPasteboard.general.writeObjects([item])
            replyHandler(copied ? true : nil, copied ? nil : L("clipboard.png.unavailable"))
            return
        }
        if message.name == "projectDirectory" { projectDirectory(payload, reply: replyHandler); return }
        if message.name == "chooseFont" {
            replyHandler(chooseFont(payload), nil)
            return
        }
        if message.name == "preferences" {
            guard let key = payload["key"], key.count <= 200, let value = payload["value"], value.utf8.count <= 65536,
                  key == "archi-sirius.database-url" || key == InterfaceProfile.key || key.hasPrefix("archi-sirius.palette-sections.") || key.hasPrefix("archi-sirius.recent-tools.") || key == "studio.panel-layout.v1" || key.hasPrefix("archi-sirius.colors.") || key.hasPrefix("archi-sirius.path.") || key.hasPrefix("archi-sirius.closed.") || key.hasPrefix("archi-sirius.views.") || key == "archi-sirius.open-projects" || key == "archi-sirius.project" || key == "archi-sirius.track-selection" else {
                replyHandler(nil, L("invalid.preference"))
                return
            }
            if key == InterfaceProfile.key {
                guard let profile = InterfaceProfile.read(value) else { replyHandler(nil, L("invalid.interface.settings")); return }
                let previous = currentLanguage
                loadLanguage(profile.language)
                if previous != currentLanguage { configureMenu() }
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
              ["archisirius", "png", "xml", "drawio", "txt", "docx", "pdf", "csv", "html", "archimate", "zip"].contains((name as NSString).pathExtension),
              let encoded = payload["data"], encoded.count <= 96 * 1024 * 1024,
              let data = Data(base64Encoded: encoded) else {
            replyHandler(nil, L("invalid.export.file"))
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
                replyHandler(nil, L("could.not.save.the.file") + error.localizedDescription)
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
