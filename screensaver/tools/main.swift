// Checks the screensaver without starting it. build.py builds it as build/check.
//
//   check speed [width height]                  GPU time of every kind of moment, with one shader for all and one for each
//   check pictures <folder> <w> <h> <clock>     raw pixels of many moments, to compare with the web version's
//   check picture <file.png> <journey> <clock> <w> <h>
//   check clock <days>                           the longest the shader's clock gets in that long
//   check window <seconds>                      runs the built screensaver in a window, then stops it, and reports

import AppKit
import Metal
import ScreenSaver

setvbuf(stdout, nil, _IOLBF, 0)
let arguments = Array(CommandLine.arguments.dropFirst())
let here = URL(fileURLWithPath: CommandLine.arguments[0]).resolvingSymlinksInPath().deletingLastPathComponent()
let saver = here.appendingPathComponent("Endless Kaleidoscope.saver")
let resources = saver.appendingPathComponent("Contents/Resources")
let script = try String(contentsOf: resources.appendingPathComponent("director.js"), encoding: .utf8)

func number(_ i: Int, _ otherwise: Double) -> Double { i < arguments.count ? Double(arguments[i]) ?? otherwise : otherwise }
func milliseconds(_ work: () throws -> Void) rethrows -> Double {
    let start = CACurrentMediaTime()
    try work()
    return (CACurrentMediaTime() - start) * 1000
}

func target(_ renderer: Renderer, _ width: Int, _ height: Int) -> MTLTexture {
    let shape = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: Renderer.format, width: width, height: height, mipmapped: false)
    shape.usage = [.renderTarget, .shaderRead]
    shape.storageMode = .shared
    return renderer.device.makeTexture(descriptor: shape)!
}

func gpuTime(_ renderer: Renderer, _ director: Director, _ shader: MTLRenderPipelineState, _ texture: MTLTexture) -> Double {
    let commands = renderer.queue.makeCommandBuffer()!
    renderer.draw(director.frame, with: shader, into: texture, commands: commands)
    commands.commit()
    commands.waitUntilCompleted()
    return (commands.gpuEndTime - commands.gpuStartTime) * 1000
}

func pixels(_ texture: MTLTexture) -> Data {
    var data = Data(count: texture.width * texture.height * 4)
    data.withUnsafeMutableBytes {
        texture.getBytes($0.baseAddress!, bytesPerRow: texture.width * 4, from: MTLRegionMake2D(0, 0, texture.width, texture.height), mipmapLevel: 0)
    }
    return data
}

func moment(_ journey: Double, _ clock: Double, _ width: Int, _ height: Int) -> Director {
    let director = Director(script: script, start: journey)!
    director.setClock(clock)
    director.pack(width: width, height: height)
    return director
}

func speed() throws {
    let width = Int(number(1, 3456)), height = Int(number(2, 2234))
    var renderer: Renderer!
    print(String(format: "shader source %.0f ms", milliseconds { renderer = Renderer(resources: resources) }))
    var open: MTLRenderPipelineState!
    print(String(format: "shader for anything %.0f ms", try milliseconds { open = try renderer.build(.any) }))
    let texture = target(renderer, width, height)
    var rows: [(String, Double, Double, Double)] = []
    for n in 0..<36 {
        for part in [0.05, 0.4, 0.7, 0.85] {
            let director = moment(Double(n) + part, 0, width, height)
            var own: MTLRenderPipelineState!
            let built = try milliseconds { own = try renderer.build(director.key.simplest) }
            func median(_ shader: MTLRenderPipelineState) -> Double {
                (0..<9).map { _ in gpuTime(renderer, director, shader, texture) }.sorted()[4]
            }
            rows.append((String(format: "%.2f", Double(n) + part), median(open), median(own), built))
        }
    }
    func line(_ name: String, _ values: [Double]) {
        let v = values.sorted()
        print(String(format: "%@ median %.2f  95%% %.2f  worst %.2f ms", name.padding(toLength: 22, withPad: " ", startingAt: 0), v[v.count / 2], v[v.count * 95 / 100], v.last!))
    }
    print("\(width)x\(height), \(rows.count) moments")
    line("one shader for all", rows.map(\.1))
    line("one shader for each", rows.map(\.2))
    line("building each", rows.map(\.3))
    for row in rows.sorted(by: { $0.2 > $1.2 }).prefix(4) { print(String(format: "  slowest: journey %@  %.2f ms", row.0, row.2)) }

    var director: Director!
    print(String(format: "scene logic: load %.1f ms", milliseconds { director = Director(script: script, start: 400) }))
    var each: [Double] = []
    for _ in 0..<20000 { each.append(milliseconds { director.advance(by: 1 / 60); director.pack(width: width, height: height) }) }
    line("scene logic a frame", each)
}

func pictures() throws {
    let folder = URL(fileURLWithPath: arguments[1]), width = Int(number(2, 960)), height = Int(number(3, 620)), clock = number(4, 0)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let renderer = Renderer(resources: resources)!, texture = target(renderer, width, height)
    for n in 0..<36 {
        for part in [0.05, 0.4, 0.7, 0.85] {
            let journey = Double(n) + part, director = moment(journey, clock, width, height)
            _ = gpuTime(renderer, director, try renderer.build(director.key.simplest), texture)
            try pixels(texture).write(to: folder.appendingPathComponent(String(format: "%.2f.raw", journey)))
        }
    }
}

func picture() throws {
    let width = Int(number(4, 1728)), height = Int(number(5, 1117))
    let renderer = Renderer(resources: resources)!, texture = target(renderer, width, height)
    let director = moment(number(2, 1), number(3, 0), width, height)
    _ = gpuTime(renderer, director, try renderer.build(director.key.simplest), texture)
    let info = CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)
    let image = CGImage(width: width, height: height, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: width * 4,
                        space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: info, provider: CGDataProvider(data: pixels(texture) as CFData)!,
                        decode: nil, shouldInterpolate: false, intent: .defaultIntent)!
    try NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: arguments[1]))
}

func longRun() {
    let days = number(1, 10), director = Director(script: script, start: 1)!
    var longest: Float = 0, restarts = 0, last: Float = 0
    for _ in 0..<Int(days * 86400 / 5) {
        director.advance(by: 5)
        director.pack(width: 1728, height: 1117)
        let now = director.frame[2]
        if now < last { restarts += 1 }
        last = now
        longest = max(longest, now)
        if !(0..<Director.floats).allSatisfy({ director.frame[$0].isFinite }) { print("not a number in the frame"); exit(1) }
    }
    print(String(format: "%.0f days: the shader's clock started again %d times and never passed %.1f hours", days, restarts, longest / 3600))
}

switch arguments.first {
case "speed": try speed()
case "pictures": try pictures()
case "picture": try picture()
case "clock": longRun()
case "window": runInWindow(seconds: number(1, 10))
default: print("check speed | pictures | picture | clock | window: see tools/main.swift")
}
