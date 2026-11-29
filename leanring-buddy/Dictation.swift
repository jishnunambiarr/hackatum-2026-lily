import AVFoundation
import Speech

@MainActor
final class Dictation: ObservableObject {
    @Published private(set) var active = false
    private var engine: AVAudioEngine?
    private var task: SFSpeechRecognitionTask?
    private var generation = UUID()

    func start(update: @escaping (String) -> Void, failure: @escaping (String) -> Void) async {
        stop()
        let token = generation
        active = true
        let mic = await AVCaptureDevice.requestAccess(for: .audio)
        guard generation == token else { return }
        let permission = await withCheckedContinuation { continuation in
            SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0) }
        }
        guard generation == token else { return }
        guard mic, permission == .authorized, let recognizer = SFSpeechRecognizer(),
              recognizer.supportsOnDeviceRecognition, recognizer.isAvailable else {
            stop()
            failure("On-device dictation is unavailable. Type your question, or check Microphone and Speech Recognition permissions.")
            return
        }
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.requiresOnDeviceRecognition = true
        request.shouldReportPartialResults = true
        let engine = AVAudioEngine()
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0 else { stop(); failure("Select a microphone or type your question."); return }
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in request.append(buffer) }
        self.engine = engine
        task = recognizer.recognitionTask(with: request) { result, error in
            Task { @MainActor in
                guard self.generation == token else { return }
                if let result { update(result.bestTranscription.formattedString) }
                if error != nil || result?.isFinal == true { self.stop() }
                if error != nil { failure("Dictation stopped. Review or type your question.") }
            }
        }
        do { try engine.start() } catch { stop(); failure("Microphone unavailable. Type your question.") }
    }

    func stop() {
        generation = UUID()
        engine?.stop()
        engine?.inputNode.removeTap(onBus: 0)
        engine = nil
        task?.cancel()
        task = nil
        active = false
    }
}
