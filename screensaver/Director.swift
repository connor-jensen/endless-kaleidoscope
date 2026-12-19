// Runs the web version's scene logic (director.js) and holds the numbers it packs for each frame.

import Foundation
import JavaScriptCore

final class Director {
    /// How many floats director.js packs for one frame: 46 slots of four.
    static let floats = 46 * 4

    /// The packed frame. The script writes straight into this memory, so nothing is converted or copied.
    let frame = UnsafeMutablePointer<Float>.allocate(capacity: Director.floats)

    private let context: JSContext
    private let advanceCall: JSValue, writeCall: JSValue, upcomingCall: JSValue, packed: JSValue

    init?(script: String, start journey: Double) {
        guard let context = JSContext() else { return nil }
        context.exceptionHandler = { _, error in NSLog("Endless Kaleidoscope: %@", error?.toString() ?? "script error") }
        context.evaluateScript(script)
        guard let director = context.objectForKeyedSubscript("director"), director.isObject else { return nil }
        director.invokeMethod("start", withArguments: [journey])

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
        return stride(from: 0, to: numbers.count - 3, by: 4).flatMap { i in
            [true, false].map { ShaderKey(familyA: numbers[i], recipeA: numbers[i + 1], familyB: numbers[i + 2], recipeB: numbers[i + 3], resting: $0) }
        }
    }

    /// The shader the packed frame needs.
    var key: ShaderKey {
        ShaderKey(familyA: Int32(frame[8]), recipeA: Int32(frame[9]), familyB: Int32(frame[40]), recipeB: Int32(frame[41]), resting: frame[3] <= 0)
    }

    /// For tests: sets the clock the slow motions run on.
    func setClock(_ seconds: Double) { context.objectForKeyedSubscript("director").invokeMethod("setClock", withArguments: [seconds]) }
}
