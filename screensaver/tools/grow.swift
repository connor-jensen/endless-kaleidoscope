// Used by build.py: runs the web version's labyrinth grower once and saves the result.  grow <script> <output>

import Foundation
import JavaScriptCore

let context = JSContext()!
context.exceptionHandler = { _, error in print(error!); exit(1) }
context.evaluateScript(try String(contentsOfFile: CommandLine.arguments[1], encoding: .utf8))
let grown = context.objectForKeyedSubscript("grown")!
let reference = context.jsGlobalContextRef!
let count = JSObjectGetTypedArrayByteLength(reference, grown.jsValueRef, nil)
let bytes = JSObjectGetTypedArrayBytesPtr(reference, grown.jsValueRef, nil)!
try Data(bytes: bytes, count: count).write(to: URL(fileURLWithPath: CommandLine.arguments[2]))
