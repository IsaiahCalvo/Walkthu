// The one text field (SH-28), as Survey's phone fields: a ground well with
// the edge line, 6px corners, 44pt tall, 16pt words. Focus turns the line
// text-3 (never the accent); while busy it goes quiet. The caret and the
// selection are ink and a coral tint, never the system blue the suite keeps
// for selection on the plan.
import { forwardRef, useState, type ComponentRef } from "react";
import { TextInput, type TextInputProps } from "react-native";
import { makeStyles, useTheme } from "@/appearance";
import { fonts, radius } from "@/theme";

export const TextField = forwardRef<ComponentRef<typeof TextInput>, TextInputProps & { busy?: boolean }>(function TextField(
  { busy = false, style, onFocus, onBlur, editable, ...props },
  ref,
) {
  const { colors, theme } = useTheme();
  const styles = useStyles();
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      ref={ref}
      placeholderTextColor={colors.inkQuiet}
      selectionColor={colors.accentTint}
      cursorColor={colors.ink}
      keyboardAppearance={theme}
      editable={editable ?? !busy}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
      style={[styles.field, focused && styles.focused, busy && styles.busy, style]}
      {...props}
    />
  );
});

const useStyles = makeStyles((colors) => ({
  field: {
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius,
    backgroundColor: colors.paperDeep,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.ink,
  },
  focused: { borderColor: colors.inkMuted },
  busy: { backgroundColor: colors.paper, color: colors.inkQuiet },
}));
