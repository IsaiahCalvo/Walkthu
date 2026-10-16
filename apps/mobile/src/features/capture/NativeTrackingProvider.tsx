import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ArcoreIndoorSession } from "./ArcoreIndoorSession";
import { OriginalFlowIndoorSession } from "./OriginalFlowIndoorSession";
import { ARTIFACTS } from "../../../../../experiments/original-flow-native-runtime/pins.mjs";
import { probeOriginalFlowAssetCapability } from "../../../modules/walkthu-vio-assets/original-flow";
import { BasaltIndoorSession } from "./BasaltIndoorSession";
import type { NativeViewerProviderPortProps } from "./NativeViewerHostBridge";

/** One request chooses one camera owner. Changing sources requires closing the
 * request; each native broker still proves its own actual camera release. */
export function NativeTrackingProvider(props: NativeViewerProviderPortProps) {
  return <NativeSourceChoice key={props.request.requestId} {...props} />;
}
function NativeSourceChoice({ request, onEvent, onClose }: NativeViewerProviderPortProps) {
  const [choice, setChoice] = useState<"basalt" | "arcore" | "original-flow" | null>(null);
  const [originalFlowAvailable,setOriginalFlowAvailable]=useState(false);
  useEffect(()=>{let live=true;void probeOriginalFlowAssetCapability().then(value=>{
    if(live)setOriginalFlowAvailable(value.status==="available"&&value.assetsVerified===true&&value.runtimeProtocol==="walkthu-original-flow-native-worker-assets/v1"&&value.frontendSha256===ARTIFACTS.frontend.sha256&&value.backendSha256===ARTIFACTS.backend.sha256);
  },()=>{if(live)setOriginalFlowAvailable(false);});return()=>{live=false;};},[]);
  if (choice === "original-flow") return <OriginalFlowIndoorSession ownerScope={request.requestId} onEvent={onEvent} onClose={onClose} />;
  if (choice === "basalt") return <BasaltIndoorSession ownerScope={request.requestId} onEvent={onEvent} onClose={onClose} />;
  if (choice === "arcore") return <ArcoreIndoorSession ownerScope={request.requestId} locationAuthority="external-viewer"
    allowConditionalSdkPlane onEvent={onEvent} onClose={onClose} />;
  return <View style={styles.root}>
    <Text>Choose camera motion</Text>
    <Text style={styles.hint}>Experimental estimates need two position confirmations on the plan. Accuracy is unknown.</Text>
    <Pressable accessibilityRole="button" onPress={() => setChoice("basalt")} style={styles.button}><Text>Open-source camera motion</Text></Pressable>
    {originalFlowAvailable?<Pressable accessibilityRole="button" onPress={() => setChoice("original-flow")} style={styles.button}><Text>Experimental camera tracking</Text></Pressable>:<Text style={styles.hint}>Experimental camera tracking unavailable in this build.</Text>}
    <Pressable accessibilityRole="button" onPress={() => setChoice("arcore")} style={styles.button}><Text>ARCore camera motion</Text></Pressable>
    <Pressable accessibilityRole="button" onPress={onClose}><Text>Cancel camera motion</Text></Pressable>
  </View>;
}
const styles = StyleSheet.create({ root: { padding: 12, gap: 8 }, hint: { fontSize: 12 }, button: { padding: 10, borderWidth: 1, borderColor: "#9ca3af", borderRadius: 8 } });
