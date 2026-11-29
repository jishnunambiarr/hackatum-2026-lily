import Foundation

@main
struct SessionTests {
    @MainActor static func main() throws {
        let json = #"""
        {"version":1,"steps":[{"narration":"Start at A.","commands":[{"type":"node","id":"a","text":"A"}]},{"narration":"Compare B.","commands":[{"type":"node","id":"b","text":"B"},{"type":"arrow","from":"a","to":"b","text":"2"},{"type":"highlight","id":"b"}]}],"check":{"question":"Next?","choices":["A","B"],"answer":1,"hint":"Compare costs."}}
        """#
        let plan = try JSONDecoder().decode(TeachingPlan.self, from: Data(json.utf8))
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
