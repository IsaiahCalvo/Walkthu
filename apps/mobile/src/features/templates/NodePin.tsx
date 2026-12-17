// The Node pin, a native copy of the web's node-pin.tsx: the ring, the fill,
// the glyph (picked, or the name's first letter) or the uploaded icon, framed
// the same way. Used by the Templates rows, the Node look sheet and the
// Category chips, so a Node reads the same on the phone and on the web.
import { useState } from "react";
import { Image, Text, View } from "react-native";
import { fonts } from "@/theme";
import { pinPaint, type NodeLook } from "@/lib/templateAppearance";
import type { CategoryView } from "@/lib/templateOutbox";

/** A Category's stored columns as the look a pin draws. */
export function lookOf(category: Pick<CategoryView, "name" | "color"> & Partial<CategoryView>): NodeLook {
  return {
    name: category.name,
    color: category.color,
    fill: category.fill_color,
    textColor: category.text_color,
    glyph: category.glyph,
    iconUrl: category.iconUrl ?? null,
    iconMode: category.icon_mode ?? null,
    iconOffsetX: category.icon_offset_x ?? null,
    iconOffsetY: category.icon_offset_y ?? null,
    iconScale: category.icon_scale ?? null,
  };
}

export function NodePin({ look, size = 28 }: { look: NodeLook; size?: number }) {
  // An icon that fails to load (an expired address, a missing file offline)
  // falls back to the glyph, so a pin is never empty.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const iconFailed = !!look.iconUrl && failedUrl === look.iconUrl;
  const paint = pinPaint(iconFailed ? { ...look, iconUrl: null } : look, size);
  const onIconError = () => setFailedUrl(look.iconUrl ?? null);
  const iconTransform = [
    { translateX: paint.offsetX * size * 0.5 },
    { translateY: paint.offsetY * size * 0.5 },
    { scale: paint.scale },
  ];
  if (paint.fullbleed && paint.glyph.kind === "icon") {
    return (
      <View style={{ width: size, height: size }} accessible={false}>
        <Image source={{ uri: paint.glyph.url }} onError={onIconError} resizeMode="contain" style={{ width: size, height: size, transform: iconTransform }} />
      </View>
    );
  }
  return (
    <View
      accessible={false}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: paint.ringWidth,
        borderColor: paint.ring ?? "transparent",
        backgroundColor: paint.fill ?? "transparent",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {paint.glyph.kind === "icon" ? (
        <Image
          source={{ uri: paint.glyph.url }}
          onError={onIconError}
          resizeMode="cover"
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, transform: iconTransform }}
        />
      ) : (
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          style={{
            color: paint.text,
            fontFamily: fonts.monoMedium,
            fontSize: paint.fontSize,
            lineHeight: Math.ceil(paint.fontSize * 1.2),
            includeFontPadding: false,
            textAlign: "center",
            ...(paint.outline ? { textShadowColor: "#000000", textShadowRadius: 1.5, textShadowOffset: { width: 0, height: 0 } } : null),
          }}
        >
          {paint.glyph.text}
        </Text>
      )}
    </View>
  );
}
