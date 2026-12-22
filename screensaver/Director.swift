// Runs the web version's scene logic (director.js) and holds the numbers it packs for each frame.

import Foundation
import JavaScriptCore

final class Director {
    /// How many floats director.js packs for one frame: 56 slots of four for the shader, then the build it needs.
    static let shaderFloats = 56 * 4, floats = shaderFloats + 5

    /// The packed frame. The script writes straight into this memory, so nothing is converted or copied.
    let frame = UnsafeMutablePointer<Float>.allocate(capacity: Director.floats)

    private let context: JSContext
    private let advanceCall: JSValue, writeCall: JSValue, upcomingCall: JSValue, packed: JSValue

    /// Starts at a position, or with `opening` at the first scene from there on that rests long enough for the shaders after it to be built.
    init?(script: String, start journey: Double, opening: Bool = false) {
        guard let context = JSContext() else { return nil }
        context.exceptionHandler = { _, error in NSLog("Endless Kaleidoscope: %@", error?.toString() ?? "script error") }
        context.evaluateScript(script)
        guard let director = context.objectForKeyedSubscript("director"), director.isObject else { return nil }
        director.invokeMethod(opening ? "open" : "start", withArguments: [journey])

        frame.initialize(repeating: 0, count: Director.floats)
        let array = JSObjectMakeTypedArrayWithBytesNoCopy(
            context.jsGlobalContextRef, kJSTypedArrayTypeFloat32Array, frame,
            Director.floats * MemoryLayout<Float>.stride, nil, nil, nil)
        self.context = context
        advanceCall = director.objectForKeyedSubscript("advance")
        writeCall = director.objectForKeyedSubscript("write")
        upcomingCall = director.objectForKeyedSubscript("upcoming")
        packed = JSValue(jsValueRef: array, in: context)
    }

    deinit {
        // the script's array points at this memory, but nothing runs the script once this is gone
        frame.deallocate()
    }

    func advance(by seconds: Double) { advanceCall.call(withArguments: [seconds]) }

    /// Packs the frame for a drawing of this many pixels.
    func pack(width: Int, height: Int) { writeCall.call(withArguments: [packed, width, height]) }

    /// The shaders the next few scenes need, soonest first.
    func upcoming(scenes: Int) -> [ShaderKey] {
        let numbers = (upcomingCall.call(withArguments: [scenes]).toArray() as? [NSNumber] ?? []).map(\.int32Value)
        return stride(from: 0, to: numbers.count - 4, by: 5).map { ShaderKey(numbers[$0..<$0 + 5]) }
    }

    /// The shader the packed frame needs.
    var key: ShaderKey { ShaderKey((Director.shaderFloats..<Director.floats).map { Int32(frame[$0]) }[...]) }
}
