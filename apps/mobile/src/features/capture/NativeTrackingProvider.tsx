import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ArcoreIndoorSession } from "./ArcoreIndoorSession";
import { OriginalFlowIndoorSession } from "./OriginalFlowIndoorSession";
import { hasOriginalFlowAssetCapability } from "./original-flow-asset-capability";
import { probeOriginalFlowAssetCapability } from "../../../modules/walkthu-vio-assets/original-flow";
import {probeGenericFlowAssetCapability} from "../../../modules/walkthu-vio-assets/generic-flow";
import { BasaltIndoorSession } from "./BasaltIndoorSession";
import type { NativeViewerProviderPortProps } from "./NativeViewerHostBridge";

/** One request chooses one camera owner. Changing sources requires closing the
 * request; each native broker still proves its own actual camera release. */
export function NativeTrackingProvider(props: NativeViewerProviderPortProps) {
  return <NativeSourceChoice key={props.request.requestId} {...props} />;
}
function NativeSourceChoice({ request, onEvent, onAuxiliary, onClose }: NativeViewerProviderPortProps) {
  const [choice, setChoice] = useState<"basalt" | "arcore" | "original-flow" | "generic-flow" | null>(null);
  const [genericAvailable,setGenericAvailable]=useState(false);
  useEffect(()=>{let live=true;void probeGenericFlowAssetCapability().then(value=>{if(live)setGenericAvailable(value.status==="available");},()=>{if(live)setGenericAvailable(false);});return()=>{live=false;};},[]);
  const [originalFlowAvailable,setOriginalFlowAvailable]=useState(false);
  useEffect(()=>{let live=true;void probeOriginalFlowAssetCapability().then(value=>{
    if(live)setOriginalFlowAvailable(hasOriginalFlowAssetCapability(value));
  },()=>{if(live)setOriginalFlowAvailable(false);});return()=>{live=false;};},[]);
  if (choice === "generic-flow") return <OriginalFlowIndoorSession variant="generic321a" ownerScope={request.requestId} onEvent={onEvent} onAuxiliary={onAuxiliary} onClose={onClose} />;
  if (choice === "original-flow") return <OriginalFlowIndoorSession ownerScope={request.requestId} onEvent={onEvent} onAuxiliary={onAuxiliary} onClose={onClose} />;
  if (choice === "basalt") return <BasaltIndoorSession ownerScope={request.requestId} onEvent={onEvent} onClose={onClose} />;
  if (choice === "arcore") return <ArcoreIndoorSession ownerScope={request.requestId} locationAuthority="external-viewer"
    allowConditionalSdkPlane onEvent={onEvent} onClose={onClose} />;
  return <View style={styles.root}>
    <Text>Choose camera motion</Text>
    <Text style={styles.hint}>Experimental estimates need two position confirmations on the plan. Accuracy is unknown.</Text>
    <Pressable accessibilityRole="button" onPress={() => setChoice("basalt")} style={styles.button}><Text>Open-source camera motion</Text></Pressable>
    {genericAvailable?<Pressable accessibilityRole="button" onPress={()=>setChoice("generic-flow")} style={styles.button}><Text>Experimental camera tracking</Text></Pressable>:<Text style={styles.hint}>Current-model tracking unavailable in this build.</Text>}
    {originalFlowAvailable?<Pressable accessibilityRole="button" onPress={()=>setChoice("original-flow")} style={styles.button}><Text>Previous experimental tracking</Text></Pressable>:null}
    <Pressable accessibilityRole="button" onPress={() => setChoice("arcore")} style={styles.button}><Text>ARCore camera motion</Text></Pressable>
    <Pressable accessibilityRole="button" onPress={onClose}><Text>Cancel camera motion</Text></Pressable>
  </View>;
}
const styles = StyleSheet.create({ root: { padding: 12, gap: 8 }, hint: { fontSize: 12 }, button: { padding: 10, borderWidth: 1, borderColor: "#9ca3af", borderRadius: 8 } });
