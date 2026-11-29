import AppKit
import AVFoundation
import ScreenCaptureKit

private struct QuestionRequest: Encodable {
    let question, frame: String
    let board: TeachingBoard
    let history: [String]
    let authorized = true
}
private struct TeachingResponse: Decodable {
    let model: String
    let plan: TeachingPlan
}
@MainActor
final class LectureSession: NSObject, ObservableObject, AVSpeechSynthesizerDelegate {
    @Published var windows: [SCWindow] = []
    @Published private(set) var selected: SCWindow?
    @Published var authorized = false
    @Published var question = ""
    @Published private(set) var preview: Data?
    @Published private(set) var busy = false
    @Published var status = ""
    @Published var caption = ""
    @Published var board = TeachingBoard()
    @Published var check: KnowledgeCheck?
    @Published var feedback = ""
    @Published var model = "OpenAI"
    let dictation = Dictation()
    private let speech = AVSpeechSynthesizer()
    private let client: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.httpCookieStorage = nil
        config.timeoutIntervalForRequest = 65
        return URLSession(configuration: config)
    }()
    private var work: Task<Void, Never>?
    private var turn = UUID()
    private var lookup = UUID()
    private var history: [String] = []
    private var pendingSteps: [(TeachingStep, TeachingBoard)] = []
    private var pendingCheck: KnowledgeCheck?
    private var utterance: AVSpeechUtterance?

    override init() { super.init(); speech.delegate = self }

    func refresh() async {
        let token = UUID()
        lookup = token
        do {
            let found = try await CompanionScreenCaptureUtility.windows()
            guard lookup == token else { return }
            windows = found
            if let selected, !found.contains(where: { $0.windowID == selected.windowID && $0.title == selected.title && $0.owningApplication?.processID == selected.owningApplication?.processID }) {
                select(nil)
            }
            status = found.isEmpty ? "Open the lecture in a visible, dedicated browser window." : ""
        } catch {
            guard lookup == token else { return }
            select(nil)
            windows = []
            status = "Allow Lily in System Settings → Privacy & Security → Screen & System Audio Recording, reopen Lily, then refresh."
        }
    }
    func select(_ window: SCWindow?) {
        stop()
        selected = window
        authorized = false
        question = ""
        history = []
        board = TeachingBoard()
        caption = ""
        check = nil
        feedback = ""
        status = ""
        model = "OpenAI"
    }
    func end() { lookup = UUID(); select(nil); windows = [] }
    func stop() {
        turn = UUID()
        work?.cancel()
        work = nil
        dictation.stop()
        utterance = nil
        speech.stopSpeaking(at: .immediate)
        pendingSteps = []
        pendingCheck = nil
        preview = nil
        busy = false
        status = ""
    }
    func prepare() {
        guard let selected, authorized, validQuestion else { return }
        stop()
        busy = true
        status = "Capturing the selected window…"
        let id = turn
        work = Task {
            do {
                let image = try await CompanionScreenCaptureUtility.frame(of: selected)
                guard turn == id, authorized else { return }
                preview = image
                busy = false
                status = "Review the exact frame that will be sent."
            } catch { fail(error, id: id) }
        }
    }
    var validQuestion: Bool {
        !question.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && question.utf16.count <= 1200
    }
    func send() {
        guard authorized, selected != nil, validQuestion, let preview else { return }
        let body = QuestionRequest(question: question, frame: preview.base64EncodedString(), board: board, history: history)
        self.preview = nil
        busy = true
        status = "Lily is thinking…"
        let id = turn
        work = Task {
            do {
                var request = URLRequest(url: URL(string: "http://127.0.0.1:8787/teach")!)
                request.httpMethod = "POST"
                request.setValue("application/json", forHTTPHeaderField: "Content-Type")
                request.setValue("macos", forHTTPHeaderField: "X-Lily-Client")
                request.httpBody = try JSONEncoder().encode(body)
                let (data, response) = try await client.data(for: request)
                guard turn == id else { return }
                guard (response as? HTTPURLResponse)?.statusCode == 200 else {
                    let detail = try? JSONDecoder().decode([String:String].self, from: data)
                    throw LilyError(detail?["error"] ?? "Gateway unavailable. Check the local server and retry.")
                }
                let result = try JSONDecoder().decode(TeachingResponse.self, from: data)
                let scenes = try result.plan.scenes(startingAt: board)
                pendingSteps = Array(zip(result.plan.steps, scenes))
                pendingCheck = result.plan.check
                check = nil
                feedback = ""
                model = "OpenAI · " + result.model
                remember("Student: " + body.question)
                question = ""
                advance()
            } catch { fail(error, id: id) }
        }
    }
    private func remember(_ text: String) {
        history.append(String(text.prefix(490)))
        history = Array(history.suffix(6))
    }
    private func fail(_ error: Error, id: UUID) {
        guard turn == id else { return }
        busy = false
        status = (error as? URLError)?.code == .cannotConnectToHost ? "Start the local Lily gateway, then ask again." : error.localizedDescription
    }
    private func advance() {
        guard !pendingSteps.isEmpty else {
            busy = false
            status = ""
            check = pendingCheck
            pendingCheck = nil
            return
        }
        let (step, scene) = pendingSteps.removeFirst()
        board = scene
        caption = step.narration
        remember("Lily: " + caption)
        status = "Explaining"
        let next = AVSpeechUtterance(string: caption)
        utterance = next
        speech.speak(next)
    }
    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish spoken: AVSpeechUtterance) {
        Task { @MainActor in
            guard self.utterance === spoken else { return }
            self.utterance = nil
            self.advance()
        }
    }
}
