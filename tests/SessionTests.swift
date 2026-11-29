import Foundation

@main
struct SessionTests {
    @MainActor static func main() throws {
        let fixture = URL(fileURLWithPath: "tests/fixtures/teaching-plan-v1.json")
        let plan = try JSONDecoder().decode(TeachingPlan.self, from: Data(contentsOf: fixture))
        let scenes = try plan.scenes(startingAt: TeachingBoard())
        precondition(scenes[0].nodes.count == 1 && scenes[1].arrows.count == 1 && scenes[1].nodes[1].highlighted)
        do {
            _ = try plan.scenes(startingAt: scenes[0])
            fatalError("Duplicate id was accepted")
        } catch is LilyError {}
        let session = LectureSession()
        session.question = "Question"
        session.prepare()
        precondition(!session.busy && session.preview == nil)
        session.board = scenes[1]
        session.stop()
        precondition(session.board.nodes.count == 2 && !session.busy)
        session.end()
        precondition(session.board.nodes.isEmpty && session.question.isEmpty && !session.authorized)
        print("Native board validation, capture gate, stop and session reset passed")
    }
}
