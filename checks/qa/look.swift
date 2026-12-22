// Draws what play.js played, with Metal and no window, and follows it from frame to frame. qa.py builds it and keeps one running:
//
//   look <shader.metal> <maze> <number of function constants>
//
// and then writes one job to a line, as JSON: { base, slots, view: [x, y], pictures, limits }. It reads <base>.frames and <base>.about, writes what it finds to
// <base>.seen.json and a few numbers for every frame to <base>.seen, and prints the base when it is done.
//
// It looks at two things.
//
// Places. Where the picture at each point of a grid comes from, in its scene's own texture, worked out by the shader itself. From one frame to the
// next that gives the speed at which the picture slides there, in half-screens a second, and how far it is stretched. A point's line in time is then
// tested as play.js tests a camera's: for a break in its place (jump), its speed (corner) and its push (jolt). Whatever turns or wraps
// round without showing makes no difference here, since the picture comes from the same place as before.
//
// Pictures. A few thousand pixels from all over the picture, as the owner's screen would show them, and by how much they differ from the frame before. A colour, line or shade that comes
// or goes all at once makes one difference stand out from those beside it, though nothing has moved.

import Foundation
import Metal

setvbuf(stdout, nil, _IOLBF, 0)
let arguments = CommandLine.arguments
let device = MTLCreateSystemDefaultDevice()!, queue = device.makeCommandQueue()!
func fail(_ words: String) -> Never { FileHandle.standardError.write((words + "\n").data(using: .utf8)!); exit(1) }

let library: MTLLibrary
do { library = try device.makeLibrary(source: String(contentsOfFile: arguments[1], encoding: .utf8), options: nil) } catch { fail("The shader does not build: \(error)") }
let choices = Int(arguments[3])!

// ---------- the two textures the shaders read ----------
let maze: MTLTexture = {
    let heights = FileManager.default.contents(atPath: arguments[2])!, size = Int(Double(heights.count).squareRoot())
    let shape = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .r8Unorm, width: size, height: size, mipmapped: true)
    let texture = device.makeTexture(descriptor: shape)!, commands = queue.makeCommandBuffer()!, blit = commands.makeBlitCommandEncoder()!
    heights.withUnsafeBytes { texture.replace(region: MTLRegionMake2D(0, 0, size, size), mipmapLevel: 0, withBytes: $0.baseAddress!, bytesPerRow: size) }
    blit.generateMipmaps(for: texture); blit.endEncoding(); commands.commit()
    return texture
}()
let dice: MTLTexture = {
    let shape = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: 1024, height: 2048, mipmapped: false)
    shape.usage = [.renderTarget, .shaderRead]; shape.storageMode = .private
    let build = MTLRenderPipelineDescriptor(), pass = MTLRenderPassDescriptor(), table = device.makeTexture(descriptor: shape)!
    build.vertexFunction = library.makeFunction(name: "qaCover"); build.fragmentFunction = library.makeFunction(name: "qaDice")
    build.colorAttachments[0].pixelFormat = shape.pixelFormat
    pass.colorAttachments[0].texture = table; pass.colorAttachments[0].storeAction = .store
    let commands = queue.makeCommandBuffer()!, encoder = commands.makeRenderCommandEncoder(descriptor: pass)!
    encoder.setRenderPipelineState(try! device.makeRenderPipelineState(descriptor: build))
    encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3); encoder.endEncoding(); commands.commit()
    return table
}()

// ---------- builds of the shader, one for each kind of moment, as the page has them ----------
let lock = NSLock()
var built: [String: MTLComputePipelineState] = [:], underway: [String: DispatchGroup] = [:]
func shader(_ name: String, _ key: [Int32]) -> MTLComputePipelineState {
    var key = key
    let title = "\(name) \(key)"
    lock.lock()
    if let ready = built[title] { lock.unlock(); return ready }
    if let group = underway[title] { lock.unlock(); group.wait(); return lock.withLock { built[title]! } }
    let group = DispatchGroup(); group.enter(); underway[title] = group
    lock.unlock()
    let constants = MTLFunctionConstantValues()
    for i in 0..<choices { constants.setConstantValue(&key[i], type: .int, index: i) }
    var only = name == "places"
    constants.setConstantValue(&only, type: .bool, index: 20)
    do {
        let pipeline = try device.makeComputePipelineState(function: library.makeFunction(name: name, constantValues: constants))
        lock.withLock { built[title] = pipeline; underway[title] = nil }
        group.leave()
        return pipeline
    } catch { fail("The build \(key) of the shader failed: \(error)") }
}

struct Look { var width, height, slots, first: UInt32; var spanX, spanY, step, screen: Float }

func run(_ shader: MTLComputePipelineState, _ look: Look, _ frames: MTLBuffer, _ out: MTLBuffer, _ size: MTLSize) {
    var look = look
    let commands = queue.makeCommandBuffer()!, encoder = commands.makeComputeCommandEncoder()!
    encoder.setComputePipelineState(shader)
    encoder.setBuffer(frames, offset: 0, index: 0); encoder.setBuffer(out, offset: 0, index: 1)
    encoder.setBytes(&look, length: MemoryLayout<Look>.stride, index: 2)
    encoder.setTexture(maze, index: 0); encoder.setTexture(dice, index: 1)
    let wide = shader.threadExecutionWidth
    encoder.dispatchThreads(size, threadsPerThreadgroup: MTLSize(width: min(wide, size.width), height: 1, depth: 1))
    encoder.endEncoding(); commands.commit(); commands.waitUntilCompleted()
    if let error = commands.error { fail("Drawing failed: \(error)") }
}

let SIDE = 12                                            // of a block of the picture's pixels
let W = 48, H = 32, N = W * H, STEP: Float = 5e-4, ABOUT = 22
/// Frames either side over which a bend in a point's line is measured: see play.js.
let SHORT = 2, LONG = 8, KEPT = 2 * LONG + 1
/// Tiles this many times smaller than life are too small to tell how their speed changes: a point passes from one to the next in a few frames.
/// Breaks in the speed are held against this many points at least. Some point or other always bends, as where it lies passes a mirror. In tiles so small that a dozen are left to go by, two
/// or three such would be a good part of the picture.
let FEW = N / 4
let CROWD: Float = 6
/// What is kept of each frame for the graph: see qa.py, which reads them in this order.
let KINDS = 13
enum Kind: Int { case speed, fast, stretch, share0, share1, jump, corner, jolt, jumpSize, cornerSize, joltSize, differs, broken }

struct Job {
    let base: String, slots: Int, view: [Double], pictures: Bool, jump, corner, jolt, speed, stretch: Float
    init(_ line: String) {
        let j = try! JSONSerialization.jsonObject(with: line.data(using: .utf8)!) as! [String: Any], l = j["limits"] as! [String: Double]
        base = j["base"] as! String; slots = j["slots"] as! Int; view = j["view"] as! [Double]; pictures = j["pictures"] as! Bool
        jump = Float(l["jump"]!); corner = Float(l["corner"]!); jolt = Float(l["jolt"]!); speed = Float(l["speed"]!); stretch = Float(l["stretch"]!)
    }
}

/// How fast each point of one scene slides, for the last KEPT frames: x, y, and which way round the picture is there (0 where it is not known).
final class Trail {
    var v = [SIMD2<Float>](repeating: .zero, count: KEPT * N), way = [Int8](repeating: 0, count: KEPT * N), pace = [Float](repeating: 0, count: KEPT * N)
    var last = -1
}

func quantile(_ list: inout [Float], _ share: Double) -> Float {
    guard !list.isEmpty else { return 0 }
    list.sort()
    return list[min(list.count - 1, Int(Double(list.count) * share))]
}

/// What a twentieth of the screen is above: 0 if there are not even that many.
func topmost(_ list: inout [Float]) -> Float {
    guard list.count > N / 20 else { return 0 }
    list.sort()
    return list[list.count - 1 - N / 20]
}

func handle(_ job: Job) {
    let data = FileManager.default.contents(atPath: job.base + ".frames")!, count = data.count / (16 * job.slots)
    let aboutData = FileManager.default.contents(atPath: job.base + ".about")!
    let about = aboutData.withUnsafeBytes { Array($0.bindMemory(to: Double.self)) }
    let frames = data.withUnsafeBytes { device.makeBuffer(bytes: $0.baseAddress!, length: max(16, data.count), options: .storageModeShared)! }
    func number(_ f: Int, _ i: Int) -> Double { about[f * ABOUT + i] }
    func key(_ f: Int) -> [Int32] { (6..<14).map { Int32(number(f, $0)) } }
    let shift = (0..<2).map { places(of: "uLayer[\($0)].mat") }, firstMirror = (0..<2).map { places(of: "uLayer[\($0)].p0") }
    let floats = frames.contents().bindMemory(to: Float.self, capacity: count * job.slots * 4)

    var kept = [Float](repeating: 0, count: count * KINDS)
    func keep(_ f: Int, _ kind: Kind, _ value: Float) { kept[f * KINDS + kind.rawValue] = value }

    // 120 pixels along the picture's shorter side, in blocks of 12 by 12
    let small = min(job.view[0], job.view[1]), PW = Int((10 * job.view[0] / small).rounded()) * SIDE, PH = Int((10 * job.view[1] / small).rounded()) * SIDE
    let BX = PW / SIDE, BY = PH / SIDE, B = BX * BY
    // for each block, by how much its pixels differ from the frame before; and by how much all of them together have turned lighter, or to another
    // colour. What moves makes the first large and leaves the second small, so a change of colour shows in that even where much is going on
    var blocks = [Float](repeating: 0, count: job.pictures ? count * B : 0), tones = blocks, tone = [Float](repeating: 0, count: count), lastPicture = [Float](repeating: 0, count: PW * PH * 3)
    let batch = 128
    let placed = device.makeBuffer(length: batch * 3 * N * 32, options: .storageModeShared)!
    let drawn = job.pictures ? device.makeBuffer(length: batch * PW * PH * 12, options: .storageModeShared)! : nil

    var trails: [Int: Trail] = [:]
    var lastPlaces = [SIMD4<Float>](repeating: .zero, count: 6 * N)
    let sides = N * 3

    var start = 0
    while start < count {
        let k = key(start)
        var end = start + 1
        while end < count, end - start < batch, key(end) == k { end += 1 }
        let n = end - start
        var look = Look(width: UInt32(W), height: UInt32(H), slots: UInt32(job.slots), first: UInt32(start), spanX: Float(job.view[0]), spanY: Float(job.view[1]), step: STEP, screen: job.view[0] < job.view[1] ? 1206 : 2234)
        run(shader("places", k), look, frames, placed, MTLSize(width: N, height: 3, depth: n))
        if let drawn {
            look.width = UInt32(PW); look.height = UInt32(PH)
            run(shader("pictures", k), look, frames, drawn, MTLSize(width: PW, height: PH, depth: n))
        }
        let shots = placed.contents().bindMemory(to: SIMD4<Float>.self, capacity: n * sides * 2)
        for i in 0..<n {
            let f = start + i, shot = shots + i * sides * 2, dt = Float(number(f, 0)), rate = Float(max(1, number(f, 1)))
            var speeds: [Float] = [], stretches: [Float] = [], bends: [Float] = [], jolts: [Float] = [], jumps: [Float] = []
            speeds.reserveCapacity(2 * N); stretches.reserveCapacity(2 * N)
            var seen = [0, 0], broken = 0, middling = 0
            for slot in 0..<2 {
                let id = Int(number(f, 4 + slot))
                if id < 0 { continue }
                let trail = trails[id] ?? Trail()
                trails[id] = trail
                let was = f > 0 ? (0..<2).first { Int(number(f - 1, 4 + $0)) == id } : nil
                if trail.last != f - 1 { for j in 0..<trail.way.count { trail.way[j] = 0 } }
                trail.last = f
                let ring = (f % KEPT) * N
                let mat = floats + (f * job.slots + shift[slot]) * 4
                var slid = SIMD2<Float>.zero
                if let was { let old = floats + ((f - 1) * job.slots + shift[was]) * 4; slid = [mat[0] - old[0], mat[1] - old[1]] }
                let isFractal = k[slot == 0 ? 1 : 3] == 4, own = isFractal ? floats[(f * job.slots + firstMirror[slot]) * 4] : mat[3]
                if isFractal { slid = .zero }                      // it has no texture of its own to slide
                let crowded = (CROWD * own) * (CROWD * own)
                for q in 0..<N {
                    let c = shot[2 * q + slot]
                    trail.way[ring + q] = 0; trail.pace[ring + q] = -1
                    if !(c.z > 0.02) { if c.z.isNaN { broken += 1 }; continue }
                    seen[slot] += 1
                    if c.z <= 0.1 { continue }                     // hardly visible here
                    let x = shot[2 * (q + N) + slot], y = shot[2 * (q + 2 * N) + slot]
                    let a = (x.x - c.x) / STEP, b = (y.x - c.x) / STEP, d = (x.y - c.y) / STEP, e = (y.y - c.y) / STEP
                    let T = a * a + b * b + d * d + e * e, D = a * e - b * d, root = max(0, T * T / 4 - D * D).squareRoot()
                    let stretch = ((T / 2 + root) / max(T / 2 - root, 1e-12)).squareRoot()
                    if !stretch.isFinite { broken += 1; continue }
                    if abs(D) < crowded { stretches.append(stretch) }      // (in smaller tiles, two points side by side are often in different ones)
                    guard let was else { continue }
                    let o = lastPlaces[2 * q + was]
                    if o.z <= 0.1 || D == 0 { continue }
                    // How the picture lies half-way between the two frames: where it bends, as in round mirrors, taking it from one of them would make
                    // long steps look faster or slower than short ones
                    var (ja, jb, jd, je, J) = (a, b, d, e, D)
                    let ox = lastPlaces[2 * (q + N) + was], oy = lastPlaces[2 * (q + 2 * N) + was]
                    let a0 = (ox.x - o.x) / STEP, b0 = (oy.x - o.x) / STEP, d0 = (ox.y - o.y) / STEP, e0 = (oy.y - o.y) / STEP, D0 = a0 * e0 - b0 * d0
                    if D0 * D > 0 && abs(D0) < 2 * abs(D) && abs(D) < 2 * abs(D0) { ja = (a + a0) / 2; jb = (b + b0) / 2; jd = (d + d0) / 2; je = (e + e0) / 2; J = ja * je - jb * jd }
                    let u = (c.x - o.x + slid.x) / dt, w = (c.y - o.y + slid.y) / dt
                    let v = SIMD2<Float>((je * u - jb * w) / J, (ja * w - jd * u) / J)
                    if !v.x.isFinite || !v.y.isFinite { continue }
                    let pace = (v * v).sum().squareRoot()
                    speeds.append(pace)
                    trail.v[ring + q] = v; trail.pace[ring + q] = pace
                    trail.way[ring + q] = abs(D) < crowded ? (D < 0 ? -1 : 1) : 0
                }
                // breaks in each point's line, about the frame LONG before this one, and jumps about the one two before
                func before(_ frame: Int) -> Int { ((frame % KEPT) + KEPT) % KEPT * N }
                if f >= 4 {
                    let far = before(f), r0 = before(f - 1), r1 = before(f - 2), r2 = before(f - 3), dtWas = Float(number(f - 2, 0)), limit = job.jump * Float(max(1, number(f - 2, 1)))
                    for q in 0..<N {
                        let p1 = trail.pace[r1 + q], p0 = trail.pace[r0 + q], p2 = trail.pace[r2 + q], p = trail.pace[far + q]
                        if p1 < 0 || p0 < 0 || p2 < 0 { continue }
                        middling += 1
                        let j = (p1 - max(p2, p < 0 ? p0 : min(p0, p))) * dtWas      // (it may be back where it belongs one frame later: as fast a move again)
                        if j > limit { jumps.append(j) }
                    }
                }
                if f >= 2 * LONG {
                    let m = f - LONG, r = before(m)
                    func time(_ frame: Int) -> Float { // the middle of a frame's step, counted from frame m's
                        var t: Float = 0
                        if frame > m { for g in (m + 1)...frame { t += Float(number(g, 0)) }; t += Float(number(m, 0) - number(frame, 0)) / 2 }
                        if frame < m { for g in (frame + 1)...m { t -= Float(number(g, 0)) }; t += Float(number(m, 0) - number(frame, 0)) / 2 }
                        return t
                    }
                    let after1 = before(m + 1), before1 = before(m - 1), afterS = before(m + SHORT), beforeS = before(m - SHORT), afterL = before(m + LONG), beforeL = before(m - LONG)
                    let t1 = time(m + 1), u1 = -time(m - 1), tS = time(m + SHORT), uS = -time(m - SHORT), tL = time(m + LONG), uL = -time(m - LONG)
                    for q in 0..<N {
                        let way = trail.way[r + q]
                        if way == 0 || trail.way[after1 + q] != way || trail.way[before1 + q] != way { continue }
                        let v = trail.v[r + q]
                        let corner = trail.v[after1 + q] - v - (v - trail.v[before1 + q]) * (t1 / u1)
                        bends.append((corner * corner).sum().squareRoot())
                        if trail.way[afterS + q] != way || trail.way[beforeS + q] != way || trail.way[afterL + q] != way || trail.way[beforeL + q] != way { continue }
                        let s = (trail.v[afterS + q] - v) / tS - (v - trail.v[beforeS + q]) / uS, l = (trail.v[afterL + q] - v) / tL - (v - trail.v[beforeL + q]) / uL
                        // the push before and after: the same break has to show close by and farther off, pointing the same way
                        let along = (s * l).sum(), far = (l * l).sum().squareRoot(), near = (s * s).sum().squareRoot()
                        jolts.append(along > 0.5 * far * near ? min(near, far) : 0)
                    }
                }
            }
            for id in Array(trails.keys) where trails[id]!.last < f - 2 { trails[id] = nil }
            for q in 0..<6 * N { lastPlaces[q] = shot[q] }
            keep(f, .share0, Float(seen[0]) / Float(N)); keep(f, .share1, Float(seen[1]) / Float(N)); keep(f, .broken, Float(broken) / Float(N))
            // a speed is a fault if it is over the limit whatever the pace it is played at, so what is scrolled is held against its own
            keep(f, .fast, Float(speeds.lazy.filter { $0 > job.speed * rate }.count) / Float(N))
            keep(f, .speed, topmost(&speeds)); keep(f, .stretch, topmost(&stretches))
            if f >= 4 { keep(f - 2, .jump, Float(jumps.count) / Float(max(middling, N / 20))); keep(f - 2, .jumpSize, quantile(&jumps, 0.5)) }
            if f >= 2 * LONG {
                let m = f - LONG, pace = Float(max(1, number(m, 1), number(m + 1, 1), number(m - 1, 1)))
                var over = bends.filter { $0 > job.corner * pace }, hard = jolts.filter { $0 > job.jolt * pace * pace }
                keep(m, .corner, Float(over.count) / Float(max(bends.count, FEW))); keep(m, .cornerSize, quantile(&over, 0.5))
                keep(m, .jolt, Float(hard.count) / Float(max(jolts.count, FEW))); keep(m, .joltSize, quantile(&hard, 0.5))
            }
            if let drawn {
                let now = drawn.contents().bindMemory(to: Float.self, capacity: n * PW * PH * 3) + i * PW * PH * 3
                if f > 0 {
                    var total: Float = 0, all = SIMD3<Float>.zero
                    let scale: Float = 255 / Float(SIDE * SIDE * 3) / max(1, dt * rate * 60)      // as if a sixtieth of a second had passed
                    for by in 0..<BY { for bx in 0..<BX {
                        var sum: Float = 0, turned = SIMD3<Float>.zero
                        for y in by * SIDE..<(by + 1) * SIDE {
                            let row = (y * PW + bx * SIDE) * 3
                            for x in stride(from: row, to: row + 3 * SIDE, by: 3) {
                                let d = SIMD3<Float>(now[x] - lastPicture[x], now[x + 1] - lastPicture[x + 1], now[x + 2] - lastPicture[x + 2])
                                sum += abs(d.x) + abs(d.y) + abs(d.z); turned += d
                            }
                        }
                        blocks[f * B + by * BX + bx] = sum * scale; total += sum * scale
                        tones[f * B + by * BX + bx] = (abs(turned.x) + abs(turned.y) + abs(turned.z)) * scale; all += turned * scale
                    } }
                    keep(f, .differs, total / Float(B)); tone[f] = (abs(all.x) + abs(all.y) + abs(all.z)) / Float(B)
                }
                for x in 0..<PW * PH * 3 { lastPicture[x] = now[x] }
            }
        }
        start = end
    }

    // ---------- pops: a difference that stands out from those of the frames around it ----------
    var pops: [[String: Any]] = []
    if job.pictures && count > 24 {
        for f in 2..<count - 1 {
            // the frame after may share in it; those a little farther off say what is usual here
            let near = [Int](max(1, f - 12)..<max(1, f - 1)) + [Int](min(count, f + 2)..<min(count, f + 13))
            var worst: Float = 0, place = 0, many = 0, coloured = 0
            for b in 0..<B {
                let hue = tones[f * B + b]
                if hue > 0.5 {
                    var usual: Float = 0
                    for g in near { usual = max(usual, tones[g * B + b]) }
                    if hue > 3 * usual + 0.5 { coloured += 1 }
                }
                let now = blocks[f * B + b]
                if now < 1.0 { continue }
                if now < 3 * max(blocks[(f - 1) * B + b], blocks[(f + 1) * B + b]) && !(now >= blocks[(f - 1) * B + b] && now >= blocks[(f + 1) * B + b]) { continue }
                var usual: Float = 0
                for g in near { usual = max(usual, blocks[g * B + b]) }
                if now > 3 * usual + 1.5 { many += 1; if now - usual > worst { worst = now - usual; place = b } }
            }
            var usual: Float = 0
            for g in near { usual = max(usual, kept[g * KINDS + Kind.differs.rawValue]) }
            let whole = kept[f * KINDS + Kind.differs.rawValue]
            var usualTone: Float = 0
            for g in near { usualTone = max(usualTone, tone[g]) }
            let recoloured = tone[f] > 3 * usualTone + 0.15 + 0.02 * whole || coloured >= max(8, B / 20)
            if recoloured || many >= max(5, B / 32) || worst > 12 || whole > 2 * usual + 0.25 {
                pops.append(["frame": f, "size": whole, "usual": usual, "blocks": max(many, coloured), "of": B, "tone": tone[f], "usualTone": usualTone, "recoloured": recoloured, "worst": worst,
                             "x": (Double(place % BX) + 0.5) / Double(BX) * 2 - 1, "y": (Double(place / BX) + 0.5) / Double(BY) * 2 - 1])
            }
        }
    }
    kept.withUnsafeBytes { try! Data($0).write(to: URL(fileURLWithPath: job.base + ".seen")) }
    try! JSONSerialization.data(withJSONObject: ["pops": pops]).write(to: URL(fileURLWithPath: job.base + ".seen.json"))
}

/// The slot of an input, by its name: the list follows the arguments.
let slotsByName: [String: Int] = {
    let j = try! JSONSerialization.jsonObject(with: arguments[4].data(using: .utf8)!) as! [String: Int]
    return j
}()
func places(of name: String) -> Int { slotsByName[name]! }

let work = DispatchQueue(label: "jobs", attributes: .concurrent), all = DispatchGroup(), room = DispatchSemaphore(value: 6)
while let line = readLine() {
    room.wait()
    work.async(group: all) { autoreleasepool { let job = Job(line); handle(job); print(job.base) }; room.signal() }
}
all.wait()
