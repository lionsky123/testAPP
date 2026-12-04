import Foundation
import RealityKit
import SwiftUI

struct PanoramaFrame: Decodable, Equatable {
    let file: String
    let title: String
    let titleEn: String?
    let heading: Float

    var url: URL { Bundle.main.bundleURL.appending(path: "Web").appending(path: file) }

    func localizedTitle(in language: AppLanguage) -> String { language.text(title, titleEn ?? title) }
}

struct PanoramaSite: Decodable, Equatable {
    let id: String
    let name: String
    let nameEn: String?
    let photos: [PanoramaFrame]

    func localizedName(in language: AppLanguage) -> String { language.text(name, nameEn ?? name) }

    var showsPhotoGallery: Bool { id == "huxinting" }

    private struct Catalog: Decodable {
        let sites: [PanoramaSite]
    }

    private static let catalog: Catalog? = {
        guard let url = Bundle.main.url(forResource: "panoramas", withExtension: "json", subdirectory: "Web"),
              let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(Catalog.self, from: data)
    }()

    static func find(_ id: String) -> PanoramaSite? {
        catalog?.sites.first { $0.id == id }
    }
}

struct ImmersiveView: View {
    let state: LakeImmersionState
    let site: PanoramaSite
    let returnToViewer: Bool
    @Binding var language: AppLanguage
    @Environment(\.dismissImmersiveSpace) private var dismissImmersion
    @Environment(\.dismissWindow) private var dismissWindow
    @Environment(\.openWindow) private var openWindow
    @Environment(\.openURL) private var openURL
    @State private var root: Entity = {
        let entity = Entity()
        entity.isEnabled = false
        return entity
    }()
    @State private var sky: ModelEntity?
    @State private var hidSelection = false
    @State private var positioned = false
    @State private var closing = false
    @State private var request = PhotoRequest()
    @State private var visibleIndex: Int?
    @State private var loading = false
    @State private var loadFailed = false

    private struct PhotoRequest: Equatable {
        var index = 0
        var attempt = 0
    }

    var body: some View {
        Group {
            if site.showsPhotoGallery {
                PavilionPhotoGalleryView(root: root, language: language, closing: closing, onExit: beginExit)
            } else {
                panorama
            }
        }
        .task { await placeGallery() }
        .task(id: positioned && !closing && !site.showsPhotoGallery ? request : nil) {
            guard positioned, !closing, !site.showsPhotoGallery, !site.photos.isEmpty else { return }
            await showPhoto(at: request.index)
        }
        .onDisappear {
            root.children.removeAll()
            state.didClose(.panorama(site, returnToViewer: returnToViewer))
            if hidSelection {
                hidSelection = false
                openWindow(id: "selection")
            }
        }
    }

    private var panorama: some View {
        RealityView { content, attachments in
            content.add(root)
            if let controls = attachments.entity(for: "controls") {
                controls.position = [0, -0.43, -1.55]
                root.addChild(controls)
            }
        } attachments: {
            Attachment(id: "controls") { controls }
        }
    }

    private var controls: some View {
        VStack(spacing: 8) {
            HStack {
                Text(site.localizedName(in: language)).font(.headline)
                LanguagePicker(language: $language)
            }
            Text(photoStatus)
                .font(.subheadline)
                .foregroundStyle(.secondary)
            HStack(spacing: 8) {
                Button {
                    request.index -= 1
                } label: {
                    Label(language.text("上一张", "Previous"), systemImage: "chevron.left")
                }
                .disabled(loading || request.index == 0)

                if loadFailed {
                    Button(language.text("重试", "Retry")) { request.attempt += 1 }
                }

                Button {
                    request.index += 1
                } label: {
                    Label(language.text("下一张", "Next"), systemImage: "chevron.right")
                }
                .disabled(loading || request.index + 1 >= site.photos.count)

                Button(action: beginExit) {
                    Label(language.text("退出全景空间", "Exit Panorama"), systemImage: "xmark")
                }
            }
            .buttonBorderShape(.capsule)
            .disabled(closing)
        }
        .padding(.horizontal, 22)
        .padding(.vertical, 15)
        .glassBackgroundEffect(in: .rect(cornerRadius: 26))
    }

    private var photoStatus: String {
        if site.photos.isEmpty { return language.text("这个景点暂无全景图", "No panoramas are available for this spot") }
        let number = request.index + 1
        if loading { return language.text("正在载入第 \(number) 张…", "Loading panorama \(number)…") }
        if loadFailed { return language.text("第 \(number) 张全景载入失败", "Couldn’t load panorama \(number)") }
        guard let index = visibleIndex else { return language.text("正在载入全景…", "Loading panorama…") }
        return "\(site.photos[index].localizedTitle(in: language)) · \(index + 1) / \(site.photos.count)"
    }

    private func placeGallery() async {
        state.phase = .loading
        let head = try? await initialHeadTransform()
        guard !Task.isCancelled else { return }
        if let head {
            let position = head.columns.3
            root.position = [position.x, position.y, position.z]
#if targetEnvironment(simulator)
            // The simulator can report the floor origin as the opening head position.
            if site.showsPhotoGallery, root.position == .zero {
                root.position.y = 1.55
            }
#endif
            // Keep the space upright by retaining only the horizontal viewing direction.
            let viewBack = head.columns.2
            let viewRight = head.columns.0
            let horizontal = SIMD2(viewBack.x, viewBack.z)
            let yaw = simd_length_squared(horizontal) > 1e-6
                ? atan2(viewBack.x, viewBack.z)
                : atan2(-viewRight.z, viewRight.x)
            root.orientation = simd_quatf(angle: yaw, axis: [0, 1, 0])
        } else {
            // The immersive-space origin is at floor height.
            root.position = [0, 1.55, 0]
        }
        root.isEnabled = true
        positioned = true
        state.phase = .open
        hidSelection = true
        dismissWindow(id: "selection")
    }

    private func showPhoto(at index: Int) async {
        loading = true
        loadFailed = false
        let photo = site.photos[index]
        do {
            let material = try await PanoramaProjection.material(from: photo.url)
            try Task.checkCancellation()
            if let sky {
                sky.model?.materials = [material]
            } else {
                let entity = ModelEntity(mesh: try PanoramaProjection.makeSphere(), materials: [material])
                entity.name = site.name
                root.addChild(entity)
                sky = entity
            }
            sky?.orientation = simd_quatf(angle: (photo.heading - 0.5) * 2 * .pi, axis: [0, 1, 0])
            visibleIndex = index
        } catch {
            guard !Task.isCancelled else { return }
            loadFailed = true
        }
        loading = false
    }

    private func beginExit() {
        guard !closing else { return }
        closing = true
        state.phase = .closing
        Task { await exit() }
    }

    private func exit() async {
        await dismissImmersion()
        guard returnToViewer else { return }
        do {
            let url = try await WebModelServer.shared.pageURL()
            openURL(url.withLanguage(language)) { opened in
                if !opened { state.error = .returnToViewerFailed }
            }
        } catch {
            state.error = .returnToViewerFailed
        }
    }
}

@MainActor
enum PanoramaProjection {
    static func material(from image: URL) async throws -> UnlitMaterial {
        let texture = try await TextureResource(contentsOf: image, options: .init(semantic: .color))
        var material = UnlitMaterial(applyPostProcessToneMap: false)
        material.color = .init(texture: .init(texture))
        return material
    }

    static func makeSphere() throws -> MeshResource {
        let columns = 128
        let rows = 64
        let radius: Float = 24
        var positions: [SIMD3<Float>] = []
        var normals: [SIMD3<Float>] = []
        var textureCoordinates: [SIMD2<Float>] = []
        var indices: [UInt32] = []
        for row in 0...rows {
            let v = Float(row) / Float(rows)
            let latitude = (.pi / 2) - v * .pi
            for column in 0...columns {
                let u = Float(column) / Float(columns)
                let heading = (u - 0.5) * .pi * 2
                let direction = SIMD3(sin(heading) * cos(latitude), sin(latitude), -cos(heading) * cos(latitude))
                positions.append(direction * radius)
                normals.append(-direction)
                // RealityKit UVs start at the bottom of the image.
                textureCoordinates.append([u, 1 - v])
                if row < rows && column < columns {
                    let top = UInt32(row * (columns + 1) + column)
                    let bottom = top + UInt32(columns + 1)
                    if row > 0 { indices.append(contentsOf: [top, bottom, top + 1]) }
                    if row < rows - 1 { indices.append(contentsOf: [top + 1, bottom, bottom + 1]) }
                }
            }
        }
        var descriptor = MeshDescriptor(name: "Panoramic sphere")
        descriptor.positions = .init(positions)
        descriptor.normals = .init(normals)
        descriptor.textureCoordinates = .init(textureCoordinates)
        descriptor.primitives = .triangles(indices)
        return try MeshResource.generate(from: [descriptor])
    }
}
