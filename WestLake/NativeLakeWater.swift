import Foundation
import MetalKit
import RealityKit

@MainActor final class NativeLakeWater {
    private struct Band: Decodable {
        let size, frames: Int
        let period, tile, slopeRange, heightRange: Float

        func sample(at time: Float) -> SIMD4<Float> {
            let layer = time.truncatingRemainder(dividingBy: period) * Float(frames) / period
            let first = Int(layer) % frames
            return [Float(first), Float((first + 1) % frames), layer - floor(layer), 1 / tile]
        }
    }

    private struct Settings: Decodable {
        struct Shore: Decodable { let vertices, indices: Int }
        let swell, chop, ripple: Band
        let foamSize: Int
        let mesh: Shore
    }

    // Keep the layout in sync with Waves in LakeWater.metal.
    private struct Waves {
        var swell, chop, ripple, ranges: SIMD4<Float>
        var drift: Float
        var vertices: UInt32
    }

    @MainActor private struct Surface {
        let color: LowLevelTexture
        let normal: LowLevelTexture
        let material: PhysicallyBasedMaterial

        init(size: Int, roughness: Float) throws {
            let desc = LowLevelTexture.Descriptor(pixelFormat: .rgba8Unorm, width: size, height: size,
                                                  mipmapLevelCount: Int(log2(Double(size))) + 1,
                                                  textureUsage: [.shaderWrite, .shaderRead])
            color = try LowLevelTexture(descriptor: desc)
            normal = try LowLevelTexture(descriptor: desc)
            var pbr = PhysicallyBasedMaterial()
            pbr.baseColor = .init(texture: .init(try TextureResource(from: color)))
            pbr.normal = .init(texture: .init(try TextureResource(from: normal)))
            pbr.metallic = .init(floatLiteral: 0.08)
            pbr.roughness = .init(floatLiteral: roughness)
            pbr.faceCulling = .none
            material = pbr
        }
    }

    private let settings: Settings
    private let queue: MTLCommandQueue
    private let shade, lift: MTLComputePipelineState
    private let sources: [MTLTexture]
    private let surfaces: [Surface]
    private let shoreline: MTLBuffer
    private let lake: LowLevelMesh
    private var start: TimeInterval?
    private var lastUpdate = -Double.infinity

    private enum WaterError: AppLocalizedError {
        case unavailable, missingSurface(String)
        func message(in language: AppLanguage) -> String {
            switch self {
            case .unavailable:
                language.text("无法初始化湖面渲染。", "Couldn’t initialize the lake rendering.")
            case .missingSurface(let name):
                language.text("未找到湖面资源（\(name)）。", "Lake resource not found (\(name)).")
            }
        }
    }

    init(scene: Entity, bundleRoot: URL) throws {
        let dir = bundleRoot.appendingPathComponent("Native/storm")
        let config = try JSONDecoder().decode(Settings.self, from: Data(contentsOf: dir.appendingPathComponent("storm.json")))
        settings = config
        guard let device = MTLCreateSystemDefaultDevice(), let queue = device.makeCommandQueue() else { throw WaterError.unavailable }
        self.queue = queue
        let library = try device.makeDefaultLibrary(bundle: .main)
        func pipeline(_ name: String) throws -> MTLComputePipelineState {
            guard let fn = library.makeFunction(name: name) else { throw WaterError.unavailable }
            return try device.makeComputePipelineState(function: fn)
        }
        shade = try pipeline("shadeLake")
        lift = try pipeline("liftLake")
        let depthMap = dir.appendingPathComponent("LakeDepth.png")
        sources = try [
            Self.field(device, dir, "swell.rgba", config.swell.size, config.swell.frames),
            Self.field(device, dir, "chop.rgba", config.chop.size, config.chop.frames),
            Self.field(device, dir, "ripple.rgba", config.ripple.size, config.ripple.frames),
            Self.field(device, dir, "foam.r8", config.foamSize, 1),
            MTKTextureLoader(device: device).newTexture(URL: depthMap, options: [.SRGB: true, .origin: MTKTextureLoader.Origin.topLeft])
        ]
        surfaces = try [Surface(size: 1024, roughness: 0.26), Surface(size: 512, roughness: 0.52)]
        let data = try Data(contentsOf: dir.appendingPathComponent("shore-mesh.bin"), options: .mappedIfSafe)
        let count = config.mesh.vertices
        guard data.count == count * 36 + config.mesh.indices * 2,
              let buffer = data.withUnsafeBytes({ device.makeBuffer(bytes: $0.baseAddress!, length: count * 36) }) else {
            throw CocoaError(.fileReadCorruptFile)
        }
        shoreline = buffer
        lake = try Self.makeMesh(data, config.mesh)
        for (index, name) in ["OpenLake", "InnerLake", "GardenPonds"].enumerated() {
            guard let entity = scene.findEntity(named: name), var component = entity.components[ModelComponent.self] else {
                throw WaterError.missingSurface(name)
            }
            if index == 0 { component.mesh = try MeshResource(from: lake) }
            component.materials = [surfaces[index == 0 ? 0 : 1].material]
            entity.components.set(component)
        }
        advance(at: CACurrentMediaTime())
    }

    private static func field(_ device: MTLDevice, _ dir: URL, _ name: String, _ size: Int, _ layers: Int) throws -> MTLTexture {
        let data = try Data(contentsOf: dir.appendingPathComponent(name), options: .mappedIfSafe)
        let channels = layers == 1 ? 1 : 4
        let stride = size * size * channels
        guard data.count == layers * stride else { throw CocoaError(.fileReadCorruptFile) }
        let desc = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: channels == 1 ? .r8Unorm : .rgba8Unorm,
                                                             width: size, height: size, mipmapped: false)
        desc.textureType = layers == 1 ? .type2D : .type2DArray
        desc.arrayLength = layers
        desc.storageMode = .shared
        desc.usage = .shaderRead
        guard let texture = device.makeTexture(descriptor: desc) else { throw WaterError.unavailable }
        data.withUnsafeBytes { bytes in
            for i in 0..<layers {
                texture.replace(region: MTLRegionMake2D(0, 0, size, size), mipmapLevel: 0, slice: i,
                                withBytes: bytes.baseAddress! + i * stride, bytesPerRow: size * channels, bytesPerImage: stride)
            }
        }
        return texture
    }

    private static func makeMesh(_ data: Data, _ shape: Settings.Shore) throws -> LowLevelMesh {
        // Only positions change. One static buffer carries the tangent frame and UVs.
        let count = shape.vertices
        let mesh = try LowLevelMesh(descriptor: .init(vertexCapacity: count, vertexAttributes: [
            .init(semantic: .position, format: .float3, offset: 0),
            .init(semantic: .normal, format: .float3, layoutIndex: 1, offset: 0),
            .init(semantic: .tangent, format: .float3, layoutIndex: 1, offset: 12),
            .init(semantic: .bitangent, format: .float3, layoutIndex: 1, offset: 24),
            .init(semantic: .uv0, format: .float2, layoutIndex: 1, offset: 36)
        ], vertexLayouts: [.init(bufferIndex: 0, bufferStride: 12), .init(bufferIndex: 1, bufferStride: 44)],
           indexCapacity: shape.indices, indexType: .uint16))
        data.withUnsafeBytes { (raw: UnsafeRawBufferPointer) in
            mesh.withUnsafeMutableBytes(bufferIndex: 0) { $0.copyMemory(from: .init(rebasing: raw[..<(count * 12)])) }
            mesh.withUnsafeMutableBytes(bufferIndex: 1) { bytes in
                let frame = bytes.bindMemory(to: Float.self)
                let floats = raw.bindMemory(to: Float.self)
                for i in 0..<count {
                    let j = i * 11
                    frame[j] = 0; frame[j+1] = 1; frame[j+2] = 0
                    frame[j+3] = 1; frame[j+4] = 0; frame[j+5] = 0
                    frame[j+6] = 0; frame[j+7] = 0; frame[j+8] = -1
                    frame[j+9] = floats[count*6 + i*2]
                    frame[j+10] = floats[count*6 + i*2+1]
                }
            }
            mesh.withUnsafeMutableIndices { $0.copyMemory(from: .init(rebasing: raw[(count * 36)...])) }
        }
        mesh.parts.replaceAll([.init(indexCount: shape.indices,
                                     bounds: .init(min: [-0.275, 0.0138, -0.46], max: [0.375, 0.0166, 0.420]))])
        return mesh
    }

    func advance(at now: TimeInterval) {
        guard now - lastUpdate >= 1.0 / 30.0 - 0.001, let command = queue.makeCommandBuffer() else { return }
        lastUpdate = now
        if start == nil { start = now }
        let t = Float(now - (start ?? now))
        var waves = Waves(swell: settings.swell.sample(at: t), chop: settings.chop.sample(at: t), ripple: settings.ripple.sample(at: t),
                          ranges: .init(settings.swell.slopeRange, settings.chop.slopeRange, settings.ripple.slopeRange, settings.swell.heightRange),
                          drift: (t * 0.00396 / 0.025).truncatingRemainder(dividingBy: 1), vertices: UInt32(settings.mesh.vertices))
        // Acquire all RealityKit backing stores before opening a Metal encoder.
        let maps = surfaces.map { ($0.color.replace(using: command), $0.normal.replace(using: command)) }
        let positions = lake.replace(bufferIndex: 0, using: command)
        guard let compute = command.makeComputeCommandEncoder() else { return }
        compute.setComputePipelineState(shade)
        compute.setBytes(&waves, length: MemoryLayout<Waves>.stride, index: 0)
        for (i, source) in sources.enumerated() { compute.setTexture(source, index: i) }
        for (i, pair) in maps.enumerated() {
            var sheltered = i != 0
            compute.setBytes(&sheltered, length: MemoryLayout<Bool>.size, index: 1)
            compute.setTexture(pair.0, index: 5)
            compute.setTexture(pair.1, index: 6)
            compute.dispatchThreads(.init(width: pair.0.width, height: pair.0.height, depth: 1),
                                    threadsPerThreadgroup: .init(width: 16, height: 8, depth: 1))
        }
        compute.setComputePipelineState(lift)
        compute.setBuffer(shoreline, offset: 0, index: 0)
        compute.setBuffer(shoreline, offset: settings.mesh.vertices * 32, index: 1)
        compute.setBuffer(positions, offset: 0, index: 2)
        compute.setBytes(&waves, length: MemoryLayout<Waves>.stride, index: 3)
        compute.dispatchThreads(.init(width: settings.mesh.vertices, height: 1, depth: 1),
                                threadsPerThreadgroup: .init(width: 64, height: 1, depth: 1))
        compute.endEncoding()
        if let blit = command.makeBlitCommandEncoder() {
            for (color, normal) in maps {
                blit.generateMipmaps(for: color)
                blit.generateMipmaps(for: normal)
            }
            blit.endEncoding()
        }
        command.commit()
    }
}
