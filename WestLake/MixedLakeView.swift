import ARKit
import QuartzCore
import RealityKit
import SwiftUI

enum LakeImmersion: Equatable {
    case mixedLake
    case panorama(PanoramaSite, returnToViewer: Bool)

    static let panoramaSpaceID = "westlake-panorama"

    var id: String {
        switch self {
        case .mixedLake: "westlake-mr"
        case .panorama: Self.panoramaSpaceID
        }
    }

    init?(url: URL) {
        guard url.scheme == "local-testapp-westlake", url.host == "immersive" else { return nil }
        if url.path == "/mr" {
            self = .mixedLake
            return
        }
        let parts = url.pathComponents
        guard parts.count == 3, parts[1] == "panorama", let site = PanoramaSite.find(parts[2]) else { return nil }
        let returnsToViewer = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?
            .contains(URLQueryItem(name: "return", value: "viewer")) == true
        self = .panorama(site, returnToViewer: returnsToViewer)
    }

    var panoramaSite: PanoramaSite? {
        if case let .panorama(site, _) = self { return site }
        return nil
    }
}

enum LakeImmersionError: AppLocalizedError {
    case openFailed(LakeImmersion), loadFailed(any Error), returnToViewerFailed

    func message(in language: AppLanguage) -> String {
        switch self {
        case .openFailed(let destination):
            if let name = destination.panoramaSite?.localizedName(in: language) {
                return language.text("未能打开\(name)全景，请重试。", "Couldn’t open the \(name) panorama. Try again.")
            }
            return language.text("未能打开西湖混合空间，请重试。", "Couldn’t open the West Lake mixed reality space. Try again.")
        case .loadFailed(let error):
            return (error as? any AppLocalizedError)?.message(in: language)
                ?? language.text("未能载入西湖沙盘，请重试。", "Couldn’t load the West Lake model. Try again.")
        case .returnToViewerFailed:
            return language.text("未能返回网页沙盘，请点「网页渲染」重试。",
                                 "Couldn’t return to the web viewer. Select Web Viewer to try again.")
        }
    }
}

@MainActor @Observable final class LakeImmersionState {
    var destination: LakeImmersion?
    enum Phase { case closed, opening, loading, open, closing }
    var phase: Phase = .closed
    var error: LakeImmersionError?
    var canExit: Bool { phase == .open || phase == .loading }
    var isTransitioning: Bool { phase == .opening || phase == .closing }
    func didClose(_ space: LakeImmersion) {
        guard destination == space else { return }
        destination = nil
        phase = .closed
    }

    func detail(in language: AppLanguage) -> String {
        if let site = destination?.panoramaSite {
            let name = site.localizedName(in: language)
            switch phase {
            case .closed, .opening, .loading: return language.text("正在打开\(name)全景", "Opening the \(name) panorama")
            case .open: return language.text("\(name)全景", "\(name) panorama")
            case .closing: return language.text("正在退出全景", "Exiting panorama")
            }
        }
        switch phase {
        case .closed: return language.text("在真实房间里看西湖沙盘", "See the West Lake model in your room")
        case .opening: return language.text("正在进入混合空间", "Entering mixed reality")
        case .loading: return language.text("正在载入西湖沙盘", "Loading the West Lake model")
        case .open: return language.text("低头看沙盘，移动可从侧面观看", "Look down at the model and walk around to see it from different angles")
        case .closing: return language.text("正在退出混合空间", "Exiting mixed reality")
        }
    }
}

struct MixedLakeView: View {
    let state: LakeImmersionState
    @Binding var language: AppLanguage
    @Environment(\.dismissImmersiveSpace) private var dismiss
    @State private var root = Entity()
    @State private var animatedWater: NativeLakeWater?
    @State private var updates: EventSubscription?

    var body: some View {
        RealityView { content in
            content.add(root)
            updates = content.subscribe(to: SceneEvents.Update.self) { _ in
                animatedWater?.advance(at: CACurrentMediaTime())
            }
        }
        .task {
            state.phase = .loading
            do {
                let placement = try Placement.load()
                let head = try await initialHeadTransform().columns.3
                let position = SIMD3(head.x, head.y - placement.eyeToLake - 0.0152 * placement.scale, head.z)
                guard let url = Bundle.main.url(forResource: "Scenery", withExtension: "usdz", subdirectory: "Native") else {
                    throw CocoaError(.fileNoSuchFile)
                }
                let model = try await Entity(contentsOf: url)
                try Task.checkCancellation()
                Self.showBothSides(of: model)
                try NativeLakeLabels.replaceLettering(in: model, language: language)
                let water = try NativeLakeWater(scene: model, bundleRoot: Bundle.main.bundleURL)
                try Task.checkCancellation()
                root.position = position
                root.scale = SIMD3(repeating: placement.scale)
                root.addChild(model)
                animatedWater = water
                state.phase = .open
            } catch {
                guard !Task.isCancelled else { return }
                state.error = .loadFailed(error)
                await dismiss()
            }
        }
        .onChange(of: language) {
            guard let model = root.children.first else { return }
            do {
                try NativeLakeLabels.replaceLettering(in: model, language: language)
            } catch {
                state.error = .loadFailed(error)
            }
        }
        .onDisappear {
            updates?.cancel()
            updates = nil
            animatedWater = nil
            root.children.removeAll()
            state.didClose(.mixedLake)
        }
    }

    // The GLBs use double-sided materials, including causeway decks with their
    // winding facing down. RealityKit imports USD preview materials with back-face culling.
    private static func showBothSides(of entity: Entity) {
        if var model = entity.components[ModelComponent.self] {
            model.materials = model.materials.map { material in
                guard var surface = material as? PhysicallyBasedMaterial else { return material }
                surface.faceCulling = .none
                return surface
            }
            entity.components.set(model)
        }
        for child in entity.children { showBothSides(of: child) }
    }

    private struct Placement: Decodable {
        let scale: Float
        let eyeToLake: Float

        static func load() throws -> Placement {
            guard let url = Bundle.main.url(forResource: "placement", withExtension: "json", subdirectory: "Web") else {
                throw CocoaError(.fileNoSuchFile)
            }
            return try JSONDecoder().decode(Placement.self, from: Data(contentsOf: url))
        }
    }

}

@MainActor
func initialHeadTransform() async throws -> simd_float4x4 {
    let session = ARKitSession()
    let tracking = WorldTrackingProvider()
    defer { session.stop() }
    guard WorldTrackingProvider.isSupported else { throw HeadTrackingError.unavailable }
    try await session.run([tracking])
    for _ in 0..<160 {
        try Task.checkCancellation()
        if tracking.state == .running,
           let anchor = tracking.queryDeviceAnchor(atTimestamp: CACurrentMediaTime()), anchor.isTracked {
            return anchor.originFromAnchorTransform
        }
        try await Task.sleep(for: .milliseconds(50))
    }
    throw HeadTrackingError.unavailable
}

private enum HeadTrackingError: AppLocalizedError {
    case unavailable

    func message(in language: AppLanguage) -> String {
        language.text("暂时无法确定头显位置。请看向房间，待定位恢复后重试。",
                      "Headset tracking is unavailable. Look around the room, then try again.")
    }
}
