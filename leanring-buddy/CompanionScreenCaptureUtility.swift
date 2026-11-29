// Adapted from Clicky's ScreenCaptureKit JPEG capture utility (see LICENSE).
import AppKit
import ScreenCaptureKit

@MainActor
enum CompanionScreenCaptureUtility {
    static func windows() async throws -> [SCWindow] {
        let content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: true)
        return content.windows.filter {
            $0.windowLayer == 0 && $0.owningApplication?.processID != ProcessInfo.processInfo.processIdentifier
                && !($0.title ?? "").isEmpty && $0.frame.width >= 200 && $0.frame.height >= 100
        }.sorted { ($0.title ?? "") < ($1.title ?? "") }
    }

    static func frame(of selected: SCWindow) async throws -> Data {
        guard let window = try await windows().first(where: {
            $0.windowID == selected.windowID && $0.owningApplication?.processID == selected.owningApplication?.processID
                && $0.title == selected.title
        }) else { throw LilyError("The selected window closed, changed title, or moved out of view. Select the lecture again.") }
        let configuration = SCStreamConfiguration()
        let scale = min(2, 1280 / max(window.frame.width, window.frame.height))
        configuration.width = max(1, Int(window.frame.width * scale))
        configuration.height = max(1, Int(window.frame.height * scale))
        configuration.showsCursor = false
        configuration.ignoreShadowsSingleWindow = true
        let image = try await SCScreenshotManager.captureImage(contentFilter: SCContentFilter(desktopIndependentWindow: window), configuration: configuration)
        guard let data = NSBitmapImageRep(cgImage: image).representation(using: .jpeg, properties: [.compressionFactor: 0.78]),
              data.count <= 1_800_000 else { throw LilyError("Could not prepare the lecture frame. Try a smaller window.") }
        return data
    }
}
