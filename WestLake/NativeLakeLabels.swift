import CoreGraphics
import CoreText
import Foundation
import RealityKit

@MainActor
enum NativeLakeLabels {
    private struct Sign {
        let siteID: String
        let center: SIMD3<Float>
        let width: Float

        init(_ siteID: String, _ x: Float, _ y: Float, _ z: Float, _ width: Float) {
            self.siteID = siteID
            self.center = [x, y, z]
            self.width = width
        }
    }

    // Centers and widths of the existing ivory sign faces in Scenery.usdz.
    private static let signs: [Sign] = [
        .init("lingyin",       -0.511, 0.13613, -0.2317, 0.09382),
        .init("fish-garden",   -0.380, 0.09568,  0.3683, 0.12006),
        .init("lotus-garden",  -0.305, 0.06006, -0.0837, 0.11821),
        .init("nanping",       -0.266, 0.06942,  0.5343, 0.11927),
        .init("baochu",        -0.242, 0.08588, -0.5467, 0.09492),
        .init("su-causeway",   -0.238, 0.04867,  0.0413, 0.06755),
        .init("ruangongdun",   -0.184, 0.04543, -0.1497, 0.09392),
        .init("gushan",        -0.156, 0.07030, -0.3427, 0.06616),
        .init("bai-causeway",   0.015, 0.05397, -0.4197, 0.06530),
        .init("santan",         0.179, 0.04693,  0.2283, 0.11769),
        .init("huxinting",      0.187, 0.04543, -0.1637, 0.09239),
        .init("xiaoyingzhou",   0.229, 0.04543,  0.0253, 0.09306),
        .init("broken-bridge",  0.238, 0.04543, -0.3977, 0.06736),
        .init("leifeng",        0.249, 0.04991,  0.4753, 0.09368),
        .init("willows",        0.455, 0.05123,  0.1713, 0.11943),
    ]

    static func replaceLettering(in scene: Entity, language: AppLanguage) throws {
        guard let original = scene.findEntity(named: "ScenicMat_080_42") else {
            throw CocoaError(.fileReadCorruptFile)
        }
        let lettering = Entity()
        lettering.name = "Localized scenic signs"
        let tilt = simd_quatf(angle: -.pi * 48 / 180, axis: [1, 0, 0])
        for sign in signs {
            guard let site = PanoramaSite.find(sign.siteID) else { return }
            let title = site.localizedName(in: language)
            let width = sign.width * 0.92
            let height: Float = 0.025
            let texture = try makeText(title, aspect: width / height, language: language)
            var material = UnlitMaterial()
            material.color = .init(texture: .init(texture))
            material.blending = .transparent(opacity: .init(floatLiteral: 1))

            let face = ModelEntity(mesh: .generatePlane(width: width, height: height), materials: [material])
            face.name = sign.siteID
            face.orientation = tilt
            face.position = sign.center + tilt.act([0, 0, 0.00065])
            lettering.addChild(face)
        }
        // The board, trim, and leader lines are separate meshes in the scene.
        original.isEnabled = false
        scene.findEntity(named: lettering.name)?.removeFromParent()
        scene.addChild(lettering)
    }

    private static func makeText(_ title: String, aspect: Float, language: AppLanguage) throws -> TextureResource {
        let height = 192
        let width = Int((Float(height) * aspect).rounded())
        let colorSpace = CGColorSpace(name: CGColorSpace.sRGB)!
        guard let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8,
                                      bytesPerRow: width * 4, space: colorSpace,
                                      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else {
            throw CocoaError(.fileWriteUnknown)
        }
        let fontName = language.text("PingFangSC-Semibold", "HelveticaNeue-Medium")
        let font = CTFontCreateWithName(fontName as CFString, 166, nil)
        let text = NSAttributedString(string: title, attributes: [
            NSAttributedString.Key(kCTFontAttributeName as String): font,
            NSAttributedString.Key(kCTForegroundColorAttributeName as String):
                CGColor(srgbRed: 0.09, green: 0.21, blue: 0.17, alpha: 1),
        ])
        let line = CTLineCreateWithAttributedString(text)
        let bounds = CTLineGetBoundsWithOptions(line, .useGlyphPathBounds)
        let fit = min(CGFloat(width) * 0.96 / bounds.width, CGFloat(height) * 0.92 / bounds.height)
        context.clear(CGRect(x: 0, y: 0, width: width, height: height))
        context.translateBy(x: CGFloat(width) / 2, y: CGFloat(height) / 2)
        context.scaleBy(x: fit, y: fit)
        context.textPosition = CGPoint(x: -bounds.midX, y: -bounds.midY)
        CTLineDraw(line, context)
        guard let image = context.makeImage() else { throw CocoaError(.fileWriteUnknown) }
        return try TextureResource(image: image, withName: title, options: .init(semantic: .color))
    }
}
