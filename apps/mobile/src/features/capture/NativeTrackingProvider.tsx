import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { ArcoreIndoorSession } from "./ArcoreIndoorSession";
import { OriginalFlowIndoorSession } from "./OriginalFlowIndoorSession";
import { hasOriginalFlowAssetCapability } from "./original-flow-asset-capability";
import { probeOriginalFlowAssetCapability } from "../../../modules/walkthu-vio-assets/original-flow";
import {probeGenericFlowAssetCapability} from "../../../modules/walkthu-vio-assets/generic-flow";
import {NativeBasaltWitnessIndoorSession} from "../../../modules/walkthu-native-basalt/NativeBasaltWitnessIndoorSession";
import {probeNativeWitnessV2Capability} from "../../../modules/walkthu-native-basalt/witness-v2/useNativeWitnessV2Source";
import {NativeBasaltIndoorSession} from "../../../modules/walkthu-native-basalt/NativeBasaltIndoorSession";
import {probeNativeBasaltCapability} from "../../../modules/walkthu-native-basalt/ui/capability";
import { BasaltIndoorSession } from "./BasaltIndoorSession";
import type { NativeViewerProviderPortProps } from "./NativeViewerHostBridge";

/** One request chooses one camera owner. Changing sources requires closing the
 * request; each native broker still proves its own actual camera release. */
export function NativeTrackingProvider(props: NativeViewerProviderPortProps) {
  return <NativeSourceChoice key={props.request.requestId} {...props} />;
}
function NativeSourceChoice({ request, onEvent, onAuxiliary, onClose }: NativeViewerProviderPortProps) {
  const [choice, setChoice] = useState<"basalt" | "arcore" | "original-flow" | "generic-flow" | "native-basalt" | "native-basalt-v2" | null>(null);
  const [otherOptions,setOtherOptions]=useState(false);
  const [nativeV2Available,setNativeV2Available]=useState(false);
  useEffect(()=>{let live=true;void probeNativeWitnessV2Capability().then(value=>{if(live)setNativeV2Available(value.status==="available");},()=>{if(live)setNativeV2Available(false);});return()=>{live=false;};},[]);
  const [nativeAvailable,setNativeAvailable]=useState(false);
  useEffect(()=>{let live=true;void probeNativeBasaltCapability().then(value=>{if(live)setNativeAvailable(value.status==="available");},()=>{if(live)setNativeAvailable(false);});return()=>{live=false;};},[]);
  const [genericAvailable,setGenericAvailable]=useState(false);
  useEffect(()=>{let live=true;void probeGenericFlowAssetCapability().then(value=>{if(live)setGenericAvailable(value.status==="available");},()=>{if(live)setGenericAvailable(false);});return()=>{live=false;};},[]);
  const [originalFlowAvailable,setOriginalFlowAvailable]=useState(false);
  useEffect(()=>{let live=true;void probeOriginalFlowAssetCapability().then(value=>{
    if(live)setOriginalFlowAvailable(hasOriginalFlowAssetCapability(value));
  },()=>{if(live)setOriginalFlowAvailable(false);});return()=>{live=false;};},[]);
  if (choice === "native-basalt-v2") return <NativeBasaltWitnessIndoorSession ownerScope={request.requestId} onEvent={onEvent} onAuxiliary={onAuxiliary} onClose={onClose} />;
  if (choice === "native-basalt") return <NativeBasaltIndoorSession ownerScope={request.requestId} onClose={onClose} />;
  if (choice === "generic-flow") return <OriginalFlowIndoorSession variant="generic321a" ownerScope={request.requestId} onEvent={onEvent} onAuxiliary={onAuxiliary} onClose={onClose} />;
  if (choice === "original-flow") return <OriginalFlowIndoorSession ownerScope={request.requestId} onEvent={onEvent} onAuxiliary={onAuxiliary} onClose={onClose} />;
  if (choice === "basalt") return <BasaltIndoorSession ownerScope={request.requestId} onEvent={onEvent} onClose={onClose} />;
  if (choice === "arcore") return <ArcoreIndoorSession ownerScope={request.requestId} locationAuthority="external-viewer"
    allowConditionalSdkPlane onEvent={onEvent} onClose={onClose} />;
  return <View style={styles.container}><ScrollView style={styles.options} contentContainerStyle={styles.root}>
    <Text>Choose camera motion</Text>
    <Text style={styles.hint}>Experimental estimates need two plan confirmations. Accuracy is unknown.</Text>
    {genericAvailable?<Pressable accessibilityRole="button" onPress={()=>setChoice("generic-flow")} style={styles.button}><Text>Experimental camera tracking</Text></Pressable>:<Text style={styles.hint}>Current-model tracking unavailable in this build.</Text>}
    <Pressable accessibilityRole="button" accessibilityState={{expanded:otherOptions}} onPress={()=>setOtherOptions(v=>!v)} style={styles.button}><Text>Other camera options</Text></Pressable>
    {otherOptions?<View style={styles.other}>
      {nativeV2Available?<Pressable accessibilityRole="button" onPress={()=>setChoice("native-basalt-v2")} style={styles.button}><Text>Experimental native camera tracking</Text></Pressable>:null}
      {nativeAvailable?<Pressable accessibilityRole="button" onPress={()=>setChoice("native-basalt")} style={styles.button}><Text>Native camera processing · position unavailable</Text></Pressable>:null}
      <Pressable accessibilityRole="button" onPress={()=>setChoice("basalt")} style={styles.button}><Text>Open-source camera motion</Text></Pressable>
      {originalFlowAvailable?<Pressable accessibilityRole="button" onPress={()=>setChoice("original-flow")} style={styles.button}><Text>Previous experimental tracking</Text></Pressable>:null}
      <Pressable accessibilityRole="button" onPress={()=>setChoice("arcore")} style={styles.button}><Text>ARCore camera motion</Text></Pressable>
    </View>:null}
  </ScrollView><Pressable accessibilityRole="button" onPress={onClose} style={styles.cancel}><Text>Cancel camera motion</Text></Pressable></View>;
}
const styles=StyleSheet.create({container:{flex:1,minHeight:0},options:{flex:1},root:{padding:8,gap:6},other:{gap:6},hint:{fontSize:12},button:{padding:8,borderWidth:1,borderColor:"#9ca3af",borderRadius:8},cancel:{paddingHorizontal:8,paddingVertical:6}});
