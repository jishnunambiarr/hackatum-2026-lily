import SwiftUI

struct WhiteboardView: View {
    let board: TeachingBoard
    private let ink = Color(red: 0.16, green: 0.16, blue: 0.20)
    private let violet = Color(red: 0.39, green: 0.27, blue: 0.66)
    var body: some View {
        GeometryReader { geometry in
            let size = geometry.size
            let width = min(144, size.width * 0.22)
            let height: CGFloat = 52
            let positions = nodePositions(size: size, width: width, height: height)
            ZStack {
                Canvas { context, _ in
                    drawConnections(in: context, positions: positions, width: width, height: height)
                }
                ForEach(Array(board.nodes.enumerated()), id: \.element.id) { index, node in
                    Text((node.highlighted ? "★ " : "") + node.text)
                        .font(.callout.weight(.semibold)).multilineTextAlignment(.center)
                        .foregroundStyle(node.highlighted ? violet : ink)
                        .minimumScaleFactor(0.72).padding(4).frame(width: width, height: height)
                        .background(node.highlighted ? Color(red: 0.93, green: 0.90, blue: 1) : .white)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                        .overlay(RoundedRectangle(cornerRadius: 12).stroke(node.highlighted ? violet : ink.opacity(0.4), lineWidth: node.highlighted ? 3 : 1))
                        .position(positions[index])
                }
            }
        }
        .background(Color(red: 0.98, green: 0.97, blue: 0.95))
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .accessibilityElement(children: .combine)
        .accessibilityLabel((board.nodes.map(\.text) + board.arrows.map { "\($0.from) to \($0.to) \($0.text)" }).joined(separator: ". "))
    }

    private func nodePositions(size: CGSize, width: CGFloat, height: CGFloat) -> [CGPoint] {
        let center = CGPoint(x: size.width / 2, y: size.height / 2)
        if board.nodes.count == 1 { return [center] }
        let horizontalRadius = (size.width - width - 32) / 2
        let verticalRadius = (size.height - height - 24) / 2
        let spacing = 2 * CGFloat.pi / CGFloat(max(1, board.nodes.count))
        return board.nodes.indices.map { index in
            let angle = CGFloat(index) * spacing - CGFloat.pi / 2
            let x = center.x + cos(angle) * horizontalRadius
            let y = center.y + sin(angle) * verticalRadius
            return CGPoint(x: x, y: y)
        }
    }

    private func drawConnections(in context: GraphicsContext, positions: [CGPoint], width: CGFloat, height: CGFloat) {
        for arrow in board.arrows {
            guard let a = board.nodes.firstIndex(where: { $0.id == arrow.from }),
                  let b = board.nodes.firstIndex(where: { $0.id == arrow.to }) else { continue }
            let origin = positions[a], target = positions[b]
            let dx = target.x - origin.x, dy = target.y - origin.y
            let inset = min(width / (2 * max(abs(dx), 0.01)), height / (2 * max(abs(dy), 0.01)))
            let end = CGPoint(x: target.x - dx * inset, y: target.y - dy * inset)
            let angle = atan2(dy, dx)
            var path = Path()
            path.move(to: origin)
            path.addLine(to: end)
            for offset in [CGFloat(-0.48), CGFloat(0.48)] {
                path.move(to: end)
                path.addLine(to: CGPoint(x: end.x - 10 * cos(angle + offset), y: end.y - 10 * sin(angle + offset)))
            }
            context.stroke(path, with: .color(ink.opacity(0.7)), lineWidth: 1.8)
            let label = Text(arrow.text).font(.caption.bold()).foregroundColor(ink)
            context.draw(label, at: CGPoint(x: (origin.x + target.x)/2 + 8, y: (origin.y + target.y)/2 - 10))
        }
    }
}
