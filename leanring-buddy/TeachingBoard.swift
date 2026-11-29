import Foundation

struct LilyError: LocalizedError {
    var message: String
    init(_ message: String) { self.message = message }
    var errorDescription: String? { message }
}

struct BoardNode: Codable, Identifiable {
    let id: String
    var text: String
    var highlighted = false
}
struct BoardArrow: Codable {
    let from, to, text: String
}
struct BoardCommand: Decodable {
    enum Kind: String, Decodable { case node, arrow, highlight, updateText }
    let type: Kind
    let id, from, to, text: String?
}
struct TeachingStep: Decodable {
    let narration: String
    let commands: [BoardCommand]
}
struct KnowledgeCheck: Decodable {
    let question: String
    let choices: [String]
    let answer: Int
    let hint: String
}
struct TeachingPlan: Decodable {
    let version: Int
    let steps: [TeachingStep]
    let check: KnowledgeCheck

    func scenes(startingAt board: TeachingBoard) throws -> [TeachingBoard] {
        guard version == 1, (1...5).contains(steps.count), check.choices.count == 2,
              check.choices.indices.contains(check.answer), Set(check.choices).count == 2,
              check.choices.allSatisfy({ (1...100).contains($0.count) }),
              (1...200).contains(check.question.count), (1...250).contains(check.hint.count)
        else { throw TeachingBoard.invalid }
        var current = board
        var result: [TeachingBoard] = []
        for step in steps {
            guard (1...550).contains(step.narration.count), step.commands.count <= 8 else { throw TeachingBoard.invalid }
            for command in step.commands { try current.apply(command) }
            result.append(current)
        }
        guard !current.nodes.isEmpty else { throw TeachingBoard.invalid }
        return result
    }
}
struct TeachingBoard: Codable {
    static let invalid = LilyError("Lily received an invalid drawing. Your board was preserved. Try again.")
    var nodes: [BoardNode] = []
    var arrows: [BoardArrow] = []

    fileprivate mutating func apply(_ command: BoardCommand) throws {
        switch command.type {
        case .node:
            guard nodes.count < 6, let id = command.id,
                  id.range(of: #"^[a-zA-Z][a-zA-Z0-9_-]{0,31}$"#, options: .regularExpression) != nil,
                  !nodes.contains(where: { $0.id == id }), let text = command.text, (1...48).contains(text.count)
            else { throw Self.invalid }
            nodes.append(BoardNode(id: id, text: text))
        case .arrow:
            guard arrows.count < 8, let from = command.from, let to = command.to, from != to,
                  nodes.contains(where: { $0.id == from }), nodes.contains(where: { $0.id == to }),
                  !arrows.contains(where: { $0.from == from && $0.to == to }),
                  let text = command.text, text.count <= 24 else { throw Self.invalid }
            arrows.append(BoardArrow(from: from, to: to, text: text))
        case .highlight, .updateText:
            guard let index = nodes.firstIndex(where: { $0.id == command.id }) else { throw Self.invalid }
            if command.type == .highlight { nodes[index].highlighted = true }
            else {
                guard let text = command.text, (1...48).contains(text.count) else { throw Self.invalid }
                nodes[index].text = text
            }
        }
    }
}
