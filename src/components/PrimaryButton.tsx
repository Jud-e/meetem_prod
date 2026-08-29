import React from "react";
import { Pressable, Text, StyleSheet, ActivityIndicator, GestureResponderEvent } from "react-native";
import { useTheme } from "../theme/ThemeProvider";

type Props = {
  label: string;
  onPress: (e: GestureResponderEvent) => void;
  loading?: boolean;
  variant?: "primary" | "outline";
  disabled?: boolean;
};

export function PrimaryButton({ label, onPress, loading, variant = "primary", disabled }: Props) {
  const theme = useTheme();
  const isOutline = variant === "outline";

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.base,
        isOutline
          ? { backgroundColor: "transparent", borderWidth: 1.5, borderColor: theme.primary }
          : { backgroundColor: theme.primary },
        pressed && { opacity: 0.85 },
        (disabled || loading) && { opacity: 0.6 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={isOutline ? theme.primary : theme.onPrimary} />
      ) : (
        <Text style={[styles.label, { color: isOutline ? theme.primary : theme.onPrimary }]}>{label}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    height: 52,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    fontSize: 16,
    fontWeight: "600",
  },
});
