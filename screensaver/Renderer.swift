// Metal: one full-screen triangle and one fragment shader. Knows nothing about scenes; it draws what the director packs.
// One renderer serves every screen.

import Foundation
import Metal

/// Which moments a build of the shader is for, as buildFor in frame.js puts it. See shader-head.metal.
struct ShaderKey: Hashable {
    var stage: Int32, familyA: Int32, recipeA: Int32, familyB: Int32, recipeB: Int32

    init(_ numbers: ArraySlice<Int32>) {
        let n = Array(numbers)
        (stage, familyA, recipeA, familyB, recipeB) = (n[0], n[1], n[2], n[3], n[4])
    }
}

final class Renderer {
    static let format = MTLPixelFormat.bgra8Unorm

    let device: MTLDevice
    let queue: MTLCommandQueue
    private let library: MTLLibrary
    private let maze: MTLTexture, dice: MTLTexture

    private let builds = DispatchQueue(label: "shader builds", qos: .userInitiated, attributes: .concurrent)
    private let lock = NSLock()
    private var ready: [ShaderKey: MTLRenderPipelineState] = [:]
    private var order: [ShaderKey] = []                   // oldest first, to let go of builds that are long past
    private var waiting: [ShaderKey] = [], underway: Set<ShaderKey> = [], builders = 0
    private var failed: Set<ShaderKey> = []

    init?(resources: URL) {
        guard let device = MTLCreateSystemDefaultDevice(), let queue = device.makeCommandQueue() else { return nil }
        self.device = device
        self.queue = queue
        do {
            let source = try String(contentsOf: resources.appendingPathComponent("kaleidoscope.metal"), encoding: .utf8)
            library = try device.makeLibrary(source: source, options: nil)
            let heights = try Data(contentsOf: resources.appendingPathComponent("labyrinth.bin"))
            guard let maze = Renderer.makeMaze(heights, device: device, queue: queue),
                  let dice = try Renderer.rollDice(library, device: device, queue: queue) else { return nil }
            self.maze = maze
            self.dice = dice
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

    /// The table of random numbers that noise is made from. See dice() in common.glsl.
    private static func rollDice(_ library: MTLLibrary, device: MTLDevice, queue: MTLCommandQueue) throws -> MTLTexture? {
        let shape = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: 1024, height: 2048, mipmapped: false)
        shape.usage = [.renderTarget, .shaderRead]
        shape.storageMode = .private
        let build = MTLRenderPipelineDescriptor()
        build.vertexFunction = library.makeFunction(name: "cover")
        build.fragmentFunction = library.makeFunction(name: "rollDice")
        build.colorAttachments[0].pixelFormat = shape.pixelFormat
        guard let table = device.makeTexture(descriptor: shape), let commands = queue.makeCommandBuffer() else { return nil }
        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = table
        pass.colorAttachments[0].loadAction = .dontCare
        pass.colorAttachments[0].storeAction = .store
        guard let encoder = commands.makeRenderCommandEncoder(descriptor: pass) else { return nil }
        encoder.setRenderPipelineState(try device.makeRenderPipelineState(descriptor: build))
        encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        encoder.endEncoding()
        commands.commit()
        return table
    }

    // ---------- shaders ----------

    func build(_ key: ShaderKey) throws -> MTLRenderPipelineState {
        var key = key
        let constants = MTLFunctionConstantValues()
        constants.setConstantValue(&key.stage, type: .int, index: 0)
        constants.setConstantValue(&key.familyA, type: .int, index: 1)
        constants.setConstantValue(&key.recipeA, type: .int, index: 2)
        constants.setConstantValue(&key.familyB, type: .int, index: 3)
        constants.setConstantValue(&key.recipeB, type: .int, index: 4)
        let shape = MTLRenderPipelineDescriptor()
        shape.vertexFunction = library.makeFunction(name: "cover")
        shape.fragmentFunction = try library.makeFunction(name: "kaleidoscope", constantValues: constants)
        shape.colorAttachments[0].pixelFormat = Renderer.format
        return try device.makeRenderPipelineState(descriptor: shape)
    }

    /// Builds these in the background, in order, two at a time so that a long one holds nothing up, skipping any that are done or on their way. Those wanted `now` go ahead of
    /// everything that waits: with nothing to draw with, the screen stays black.
    func prepare(_ keys: [ShaderKey], now: Bool = false) {
        lock.withLock {
            let wanted = keys.filter { ready[$0] == nil && !failed.contains($0) && !underway.contains($0) }
            if now {
                waiting.removeAll { wanted.contains($0) }
                waiting.insert(contentsOf: wanted, at: 0)
            } else {
                waiting += wanted.filter { !waiting.contains($0) }
            }
            while builders < min(2, waiting.count) {
                builders += 1
                builds.async { [weak self] in while self?.buildNext() == true {} }
            }
        }
    }

    /// Builds the first that waits. False when there was none.
    private func buildNext() -> Bool {
        let next: ShaderKey? = lock.withLock {
            guard !waiting.isEmpty else { builders -= 1; return nil }
            underway.insert(waiting[0])
            return waiting.removeFirst()
        }
        guard let key = next else { return false }
        do {
            let pipeline = try build(key)
            lock.withLock { underway.remove(key); keep(pipeline, for: key) }
        } catch {
            NSLog("Endless Kaleidoscope: %@", String(describing: error))
            lock.withLock { underway.remove(key); failed.insert(key) }
        }
        return true
    }

    private func keep(_ pipeline: MTLRenderPipelineState, for key: ShaderKey) {
        ready[key] = pipeline
        order.append(key)
        // a screen needs about nine at once; this leaves room for several screens
        if order.count > 48 { ready[order.removeFirst()] = nil }
    }

    /// The shader for this frame, or nil while it is not ready. There is none that could stand in for any other: with so many layouts and
    /// textures it would take longer to build than whatever it stood in for.
    func shader(for key: ShaderKey) -> MTLRenderPipelineState? {
        let found = lock.withLock { ready[key] }
        if found == nil { prepare([key], now: true) }
        return found
    }

    /// Whether this one could not be built, and never will be.
    func gaveUp(on key: ShaderKey) -> Bool { lock.withLock { failed.contains(key) } }

    // ---------- drawing ----------

    func draw(_ frame: UnsafePointer<Float>, with shader: MTLRenderPipelineState, into target: MTLTexture, commands: MTLCommandBuffer) {
        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = target
        pass.colorAttachments[0].loadAction = .dontCare      // every pixel is drawn over
        pass.colorAttachments[0].storeAction = .store
        guard let encoder = commands.makeRenderCommandEncoder(descriptor: pass) else { return }
        encoder.setRenderPipelineState(shader)
        encoder.setFragmentBytes(frame, length: Director.shaderFloats * MemoryLayout<Float>.stride, index: 0)
        encoder.setFragmentTexture(maze, index: 0)
        encoder.setFragmentTexture(dice, index: 1)
        encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        encoder.endEncoding()
    }
}
