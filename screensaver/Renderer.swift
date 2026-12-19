// Metal: one full-screen triangle and one fragment shader. Knows nothing about scenes; it draws what the director packs.
// One renderer serves every screen.

import Foundation
import Metal

/// Which layouts and textures a build of the shader is for. See shader-head.metal.
struct ShaderKey: Hashable {
    var familyA: Int32, recipeA: Int32, familyB: Int32, recipeB: Int32, resting: Bool

    /// The build that can draw anything. It is slower, and only steps in if the right one is not ready.
    static let any = ShaderKey(familyA: -1, recipeA: -1, familyB: -1, recipeB: -1, resting: false)

    /// At rest only the scene underneath is drawn, so whatever lies over it makes no difference.
    var simplest: ShaderKey { resting ? ShaderKey(familyA: familyA, recipeA: recipeA, familyB: -1, recipeB: -1, resting: true) : self }
}

final class Renderer {
    static let format = MTLPixelFormat.bgra8Unorm

    let device: MTLDevice
    let queue: MTLCommandQueue
    private let library: MTLLibrary
    private let maze: MTLTexture

    private let builds = DispatchQueue(label: "shader builds", qos: .utility)
    private let lock = NSLock()
    private var ready: [ShaderKey: MTLRenderPipelineState] = [:]
    private var order: [ShaderKey] = []                   // oldest first, to let go of builds that are long past
    private var asked: Set<ShaderKey> = []

    init?(resources: URL) {
        guard let device = MTLCreateSystemDefaultDevice(), let queue = device.makeCommandQueue() else { return nil }
        self.device = device
        self.queue = queue
        do {
            let source = try String(contentsOf: resources.appendingPathComponent("kaleidoscope.metal"), encoding: .utf8)
            library = try device.makeLibrary(source: source, options: nil)
            let heights = try Data(contentsOf: resources.appendingPathComponent("labyrinth.bin"))
            guard let maze = Renderer.makeMaze(heights, device: device, queue: queue) else { return nil }
            self.maze = maze
        } catch {
            NSLog("Endless Kaleidoscope: %@", String(describing: error))
            return nil
        }
    }

    private static func makeMaze(_ heights: Data, device: MTLDevice, queue: MTLCommandQueue) -> MTLTexture? {
        let size = Int(Double(heights.count).squareRoot())
        let shape = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .r8Unorm, width: size, height: size, mipmapped: true)
        shape.usage = .shaderRead
        guard size > 0, let texture = device.makeTexture(descriptor: shape),
              let commands = queue.makeCommandBuffer(), let blit = commands.makeBlitCommandEncoder() else { return nil }
        heights.withUnsafeBytes {
            texture.replace(region: MTLRegionMake2D(0, 0, size, size), mipmapLevel: 0, withBytes: $0.baseAddress!, bytesPerRow: size)
        }
        blit.generateMipmaps(for: texture)
        blit.endEncoding()
        commands.commit()
        return texture
    }

    // ---------- shaders ----------

    func build(_ key: ShaderKey) throws -> MTLRenderPipelineState {
        var key = key
        let constants = MTLFunctionConstantValues()
        constants.setConstantValue(&key.familyA, type: .int, index: 0)
        constants.setConstantValue(&key.recipeA, type: .int, index: 1)
        constants.setConstantValue(&key.familyB, type: .int, index: 2)
        constants.setConstantValue(&key.recipeB, type: .int, index: 3)
        constants.setConstantValue(&key.resting, type: .bool, index: 4)
        let shape = MTLRenderPipelineDescriptor()
        shape.vertexFunction = library.makeFunction(name: "cover")
        shape.fragmentFunction = try library.makeFunction(name: "kaleidoscope", constantValues: constants)
        shape.colorAttachments[0].pixelFormat = Renderer.format
        return try device.makeRenderPipelineState(descriptor: shape)
    }

    /// Builds these in the background, in order, skipping any that are done or on their way.
    func prepare(_ keys: [ShaderKey]) {
        for key in keys.map(\.simplest) {
            let isNew = lock.withLock { asked.insert(key).inserted }
            guard isNew else { continue }
            builds.async { [weak self] in
                guard let self else { return }
                do {
                    let pipeline = try self.build(key)
                    self.lock.withLock { self.keep(pipeline, for: key) }
                } catch {
                    NSLog("Endless Kaleidoscope: %@", String(describing: error))
                }
            }
        }
    }

    private func keep(_ pipeline: MTLRenderPipelineState, for key: ShaderKey) {
        ready[key] = pipeline
        order.append(key)
        // a screen needs about six at once; this leaves room for several screens
        if order.count > 48, let old = order.firstIndex(where: { $0 != .any }) {
            let gone = order.remove(at: old)
            ready[gone] = nil
            asked.remove(gone)
        }
    }

    /// The shader for this frame: its own, or else the one that can draw anything, or nil while neither is ready.
    func shader(for key: ShaderKey) -> MTLRenderPipelineState? {
        let found = lock.withLock { ready[key.simplest] }
        if found == nil { prepare([key]) }
        return found ?? lock.withLock { ready[.any] }
    }

    // ---------- drawing ----------

    func draw(_ frame: UnsafePointer<Float>, with shader: MTLRenderPipelineState, into target: MTLTexture, commands: MTLCommandBuffer) {
        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = target
        pass.colorAttachments[0].loadAction = .dontCare      // every pixel is drawn over
        pass.colorAttachments[0].storeAction = .store
        guard let encoder = commands.makeRenderCommandEncoder(descriptor: pass) else { return }
        encoder.setRenderPipelineState(shader)
        encoder.setFragmentBytes(frame, length: Director.floats * MemoryLayout<Float>.stride, index: 0)
        encoder.setFragmentTexture(maze, index: 0)
        encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        encoder.endEncoding()
    }
}
