// Authored compile-only fixture; semantic assertions are NOT executed by hermesc.
var exact = BigInt("9007199254740993");
var cap = 9223372036854775807n;
if ((exact + 1n).toString() !== "9007199254740994" || cap.toString() !== "9223372036854775807") throw new Error("authored BigInt control");
var view = new DataView(new ArrayBuffer(8));
view.setFloat64(0, 0.5, false);
var bits = view.getUint32(0, false).toString(16).padStart(8, "0") + view.getUint32(4, false).toString(16).padStart(8, "0");
if (bits !== "3fe0000000000000") throw new Error("authored DataView control");
