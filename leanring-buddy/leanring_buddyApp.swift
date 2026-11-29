import SwiftUI
import ScreenCaptureKit

@main
struct LilyApp: App {
    @NSApplicationDelegateAdaptor(LilyDelegate.self) var delegate
    var body: some Scene { Settings { EmptyView() } }
}

@MainActor
final class LilyDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate {
    private let session = LectureSession()
    private var item: NSStatusItem?
    private var window: NSWindow?
    func applicationDidFinishLaunching(_ notification: Notification) {
        let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        item.button?.title = "✧ Lily"
        item.button?.target = self
        item.button?.action = #selector(show)
        self.item = item
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 680, height: 650),
                              styleMask: [.titled, .closable, .resizable, .miniaturizable], backing: .buffered, defer: false)
        window.title = "Lily"
        window.minSize = NSSize(width: 540, height: 470)
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.collectionBehavior = [.moveToActiveSpace, .fullScreenAuxiliary]
        window.level = .floating
        window.contentView = NSHostingView(rootView: LectureView(session: session, dictation: session.dictation))
        window.center()
        self.window = window
        show()
    }
    @objc func show() {
        NSApp.activate(ignoringOtherApps: true)
        window?.makeKeyAndOrderFront(nil)
    }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        show()
        return true
    }
    func windowWillClose(_ notification: Notification) { session.end() }
}

struct LectureView: View {
    @ObservedObject var session: LectureSession
    @ObservedObject var dictation: Dictation
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    Text("Lecture companion").font(.title.bold())
                    Spacer()
                    Menu {
                        Button("End session") { session.end() }
                        Button("Quit Lily") { NSApp.terminate(nil) }
                    } label: { Image(systemName: "ellipsis.circle") }
                    .menuStyle(.borderlessButton).fixedSize().accessibilityLabel("Session options")
                }
                Text("Pause the lecture in your browser when you have a question. Resume it there when you’re ready.")
                    .foregroundStyle(.secondary)
                HStack {
                    Picker("Lecture window", selection: Binding<CGWindowID?>(get: { session.selected?.windowID }, set: { id in
                        session.select(session.windows.first { $0.windowID == id })
                    })) {
                        Text("Select a window").tag(nil as CGWindowID?)
                        ForEach(session.windows, id: \.windowID) { window in
                            Text("\(window.owningApplication?.applicationName ?? "Window") · \(window.title ?? "")").tag(Optional(window.windowID))
                        }
                    }
                    Button(session.windows.isEmpty ? "Find windows" : "Refresh") { Task { await session.refresh() } }
                }
                if session.selected != nil {
                    Toggle("I have permission to share this lecture window with OpenAI.", isOn: Binding(get: { session.authorized }, set: {
                        if !$0 { session.select(session.selected) } else { session.authorized = true }
                    }))
                    TextField("What would you like explained?", text: $session.question, axis: .vertical)
                        .lineLimit(1...4).textFieldStyle(.roundedBorder)
                    HStack {
                        Button(dictation.active ? "Stop microphone" : "Dictate question") {
                            if dictation.active { dictation.stop() }
                            else {
                                session.stop()
                                Task { await dictation.start(update: { session.question = $0 }, failure: { session.status = $0 }) }
                            }
                        }
                        Button("Ask Lily") { session.prepare() }.buttonStyle(.borderedProminent)
                            .disabled(!session.validQuestion || !session.authorized)
                        if session.busy || session.preview != nil { Button("Stop") { session.stop() } }
                    }.disabled(!session.authorized)
                    Text("On demand · One window frame · \(session.model)").font(.caption).foregroundStyle(.secondary)
                }
                if !session.status.isEmpty { Text(session.status).font(.callout).accessibilityAddTraits(.updatesFrequently) }
                if let preview = session.preview, let image = NSImage(data: preview) {
                    Image(nsImage: image).resizable().scaledToFit().frame(maxHeight: 200)
                    Button("Send this frame and question") { session.send() }
                        .buttonStyle(.borderedProminent).disabled(!session.validQuestion)
                }
                if !session.board.nodes.isEmpty {
                    Text("Whiteboard").font(.title2.bold())
                    WhiteboardView(board: session.board).frame(height: 260)
                    Text(session.caption).textSelection(.enabled)
                    if let check = session.check {
                        Divider()
                        Text(check.question).font(.headline)
                        ForEach(check.choices.indices, id: \.self) { index in
                            Button(check.choices[index]) {
                                session.feedback = index == check.answer ? "Correct. Resume the lecture in your browser whenever you’re ready." : check.hint
                            }
                        }
                        if !session.feedback.isEmpty { Text(session.feedback) }
                    }
                    Button("Return to lecture") {
                        let app = session.selected?.owningApplication.flatMap { NSRunningApplication(processIdentifier: $0.processID) }
                        session.stop()
                        NSApp.keyWindow?.orderOut(nil)
                        app?.activate(options: [])
                    }
                }
            }.padding(24).frame(maxWidth: .infinity, alignment: .leading)
        }.tint(.indigo)
    }
}
