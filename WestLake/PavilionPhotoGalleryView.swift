import Foundation
import ImageIO
import Observation
import RealityKit
import SwiftUI

@MainActor
struct PavilionPhotoGalleryView: View {
    let root: Entity
    let language: AppLanguage
    let closing: Bool
    let onExit: () -> Void

    @State private var photos = GalleryPhoto.bundledPhotos()
    @State private var conversionTask: Task<Void, Never>?

    var body: some View {
        RealityView { content, attachments in
            content.add(root)
            if photos.isEmpty, let controls = attachments.entity(for: "gallery-empty") {
                controls.position = [0, -0.26, -1.55]
                root.addChild(controls)
            }
            for (index, photo) in photos.enumerated() {
                let angle = 2 * Float.pi * Float(index) / Float(photos.count)
                let radius: Float = 2.35
                photo.station.position = [radius * sin(angle), 0.10, -radius * cos(angle)]
                photo.station.orientation = simd_quatf(angle: -angle, axis: [0, 1, 0])
                root.addChild(photo.station)
                if let controls = attachments.entity(for: photo.number) {
                    controls.position = [0, -photo.size.y / 2 - 0.17, 0.035]
                    controls.scale = SIMD3(repeating: 1.8)
                    photo.station.addChild(controls)
                }
            }
            for photo in photos {
                guard !Task.isCancelled else { return }
                await photo.load()
            }
        } update: { _, _ in
            if #available(visionOS 26.0, *) {
                for photo in photos where photo.status == .spatial {
                    photo.fitSpatialImage()
                }
            }
        } attachments: {
            if photos.isEmpty {
                Attachment(id: "gallery-empty") {
                    VStack(spacing: 8) {
                        Text(language.text("湖心亭照片暂不可用", "Mid-Lake Pavilion photos are unavailable"))
                        exitButton
                    }
                    .padding(16)
                    .glassBackgroundEffect(in: .rect(cornerRadius: 22))
                }
            }
            ForEach(photos, id: \.number) { photo in
                Attachment(id: photo.number) { controls(for: photo) }
            }
        }
        .onChange(of: closing) {
            if closing { conversionTask?.cancel() }
        }
        .onDisappear { conversionTask?.cancel() }
    }

    private var supportsSpatialScenes: Bool {
        if #available(visionOS 26.0, *) { return true }
        return false
    }

    private var exitButton: some View {
        Button(action: onExit) {
            Label(language.text("返回", "Back"), systemImage: "chevron.backward")
        }
        .buttonBorderShape(.capsule)
        .disabled(closing)
    }

    private func controls(for photo: GalleryPhoto) -> some View {
        VStack(spacing: 6) {
            HStack(spacing: 8) {
                Button {
                    toggleSpatial(photo)
                } label: {
                    if photo.status == .converting {
                        ProgressView().controlSize(.small)
                    } else {
                        Text(photo.status == .spatial ? "2D" : "3D")
                            .fontWeight(.semibold)
                    }
                }
                .buttonBorderShape(.capsule)
                .disabled(closing || conversionTask != nil || !supportsSpatialScenes ||
                          photo.status == .loading || photo.status == .loadFailed)
                .accessibilityLabel(photo.status == .spatial
                                    ? language.text("显示原图", "Show the original photo")
                                    : language.text("转换为空间照片", "Convert photo to 3D"))
                exitButton
            }
            if let message = statusMessage(for: photo) {
                Text(message)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
            }
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 7)
        .glassBackgroundEffect(in: .rect(cornerRadius: 22))
    }

    private func statusMessage(for photo: GalleryPhoto) -> String? {
        switch photo.status {
        case .loading: language.text("正在载入照片…", "Loading photo…")
        case .loadFailed: language.text("照片载入失败", "Couldn’t load the photo")
        case .converting: language.text("正在生成空间照片…", "Generating 3D photo…")
        case .conversionFailed: language.text("转换失败，可点 3D 重试", "Conversion failed. Tap 3D to retry.")
        case .flat, .spatial: supportsSpatialScenes
            ? nil : language.text("3D 需要 visionOS 26 或更高版本", "3D requires visionOS 26 or later")
        }
    }

    private func toggleSpatial(_ photo: GalleryPhoto) {
        guard #available(visionOS 26.0, *), !closing, conversionTask == nil else { return }
        if photo.status == .spatial {
            photo.showOriginal()
            return
        }
        if photo.spatial.components[ImagePresentationComponent.self] != nil {
            photo.showSpatial()
            return
        }

        photo.status = .converting
        conversionTask = Task { @MainActor in
            defer { conversionTask = nil }
            do {
                let image = try await ImagePresentationComponent.Spatial3DImage(contentsOf: photo.url)
                try Task.checkCancellation()
                try await image.generate()
                try Task.checkCancellation()
                var component = ImagePresentationComponent(spatial3DImage: image)
                component.desiredViewingMode = .spatial3D
                photo.spatial.components.set(component)
                photo.showSpatial()
            } catch {
                if !Task.isCancelled { photo.status = .conversionFailed }
            }
        }
    }
}

@MainActor
@Observable
private final class GalleryPhoto {
    enum Status { case loading, flat, converting, spatial, loadFailed, conversionFailed }

    let number: Int
    let url: URL
    let size: SIMD2<Float>
    let station = Entity()
    let spatial = Entity()
    private let original = ModelEntity()
    var status: Status = .loading

    private init?(number: Int, url: URL) {
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [String: Any],
              let width = properties[kCGImagePropertyPixelWidth as String] as? NSNumber,
              let height = properties[kCGImagePropertyPixelHeight as String] as? NSNumber else { return nil }
        let pixels = SIMD2(width.floatValue, height.floatValue)
        guard min(pixels.x, pixels.y) > 0 else { return nil }

        self.number = number
        self.url = url
        size = pixels * (1.35 / max(pixels.x, pixels.y))
        spatial.isEnabled = false
        spatial.scale = SIMD3(repeating: 0.001)
        station.addChild(original)
        station.addChild(spatial)
    }

    static func bundledPhotos() -> [GalleryPhoto] {
        (Bundle.main.urls(forResourcesWithExtension: "jpg", subdirectory: nil) ?? [])
            .compactMap { url -> GalleryPhoto? in
                let stem = url.deletingPathExtension().lastPathComponent
                let prefix = "huxinting_"
                guard stem.hasPrefix(prefix), let number = Int(stem.dropFirst(prefix.count)),
                      number > 0 else { return nil }
                return GalleryPhoto(number: number, url: url)
            }
            .sorted { $0.number < $1.number }
    }

    func load() async {
        guard status == .loading else { return }
        do {
            let material = try await PanoramaProjection.material(from: url)
            try Task.checkCancellation()
            original.model = ModelComponent(mesh: .generatePlane(width: size.x, height: size.y), materials: [material])
            status = .flat
        } catch {
            if !Task.isCancelled { status = .loadFailed }
        }
    }

    func showOriginal() {
        spatial.isEnabled = false
        original.isEnabled = true
        status = .flat
    }

    func showSpatial() {
        spatial.isEnabled = true
        status = .spatial
    }

    @available(visionOS 26.0, *)
    func fitSpatialImage() {
        guard let screen = spatial.observable.components[ImagePresentationComponent.self]?.presentationScreenSize,
              screen.x > 0, screen.y > 0 else { return }
        let scale = min(size.x / screen.x, size.y / screen.y)
        if spatial.scale.x != scale { spatial.scale = SIMD3(repeating: scale) }
        if original.isEnabled { original.isEnabled = false }
    }
}
