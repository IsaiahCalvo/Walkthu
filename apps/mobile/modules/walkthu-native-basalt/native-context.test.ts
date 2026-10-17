// Authored source/crypto controls only; no native library or real sensor data.
import {createHash} from "node:crypto";
import {describe,it,expect} from "vitest";
import {base64,sha256Text,utf8,exactNs,inspectNativeAdmission,JNI_FACADE_SHA256} from "./native-context";

describe("exact model preparation primitives",()=>{
 it("matches installed SHA256 empty vector",()=>expect(sha256Text("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"));
 it("matches installed SHA256 abc vector",()=>expect(sha256Text("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"));
 it("keeps UTF8 supplementary planes exact",()=>expect([...utf8("é😀",6)]).toEqual([195,169,240,159,152,128]));
 it("matches independent UTF8 SHA256 encoding",()=>expect(sha256Text("é😀")).toBe(createHash("sha256").update("é😀","utf8").digest("hex")));
 it("rejects lone surrogates instead of replacing them",()=>expect(()=>utf8("\ud800",64)).toThrow("noncanonical"));
 it("caps actual UTF8 bytes",()=>expect(()=>utf8("é",1)).toThrow("cap"));
 it("encodes original bytes as canonical Base64",()=>expect(base64(new Uint8Array([0,255,128,65]))).toBe("AP+AQQ=="));
 it("preserves nanoseconds beyond double integer precision",()=>expect(exactNs("9007199254740993")).toBe(9007199254740993n));
 it("rejects signed64 overflow",()=>expect(()=>exactNs("9223372036854775808")).toThrow("overflow"));
 it("rejects missing independent native evidence",()=>expect(()=>inspectNativeAdmission({status:"unavailable",protocol:"walkthu-native-basalt-owned-port/v2",reason:"missing",nativeQualified:false,hardwareQualified:false,metricPose:null},null)).toThrow("independent"));
 it("pins the actual JNI facade separately from WASM",()=>expect(JNI_FACADE_SHA256).toBe("a423809fbc8c353137cd89fadb3639ae3eda6789b77c6ca87030271cc71fe0cb"));
});
