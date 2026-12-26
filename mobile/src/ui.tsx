import React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { CARRIER_NOTE, DISCLOSURE, ESTIMATE_NOTE, colors, fonts, spacing } from "./theme";

export function Screen({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.screen, style]}>{children}</View>;
}

export function Wordmark() {
  return (
    <Text style={styles.wordmark}>
      havo<Text style={{ color: colors.coral }}>.</Text>
    </Text>
  );
}

export function Title({ children }: { children: React.ReactNode }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Body({ children, muted }: { children: React.ReactNode; muted?: boolean }) {
  return <Text style={[styles.body, muted && { color: colors.muted }]}>{children}</Text>;
}

export function Card({ children }: { children: React.ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

export function PrimaryButton({
  label,
  onPress,
  disabled,
  coral,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  coral?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.button, coral && { backgroundColor: colors.coral }, disabled && { opacity: 0.5 }]}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

export function Field(props: TextInputProps) {
  return <TextInput placeholderTextColor={colors.muted} {...props} style={[styles.input, props.style]} />;
}

export function MoneyRow({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowLabel}>{label}</Text>
        {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      </View>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

export function Compliance({ carrier }: { carrier?: boolean }) {
  return (
    <View style={styles.compliance}>
      {carrier ? <Text style={styles.complianceText}>{CARRIER_NOTE}</Text> : null}
      <Text style={styles.complianceText}>{DISCLOSURE}</Text>
      <Text style={styles.complianceText}>{ESTIMATE_NOTE}</Text>
      <Text style={styles.site}>havofl.com</Text>
    </View>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.teal} />
      <Text style={styles.body}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream, paddingHorizontal: spacing.md, paddingBottom: 28 },
  wordmark: { fontFamily: fonts.display, fontSize: 32, color: colors.navy },
  title: { fontFamily: fonts.display, fontSize: 24, color: colors.navy, marginBottom: spacing.sm },
  body: { fontFamily: fonts.body, fontSize: 15, color: colors.navy, lineHeight: 22 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
  },
  button: {
    backgroundColor: colors.teal,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: spacing.sm,
  },
  buttonText: { color: colors.white, fontFamily: fonts.bodyBold, fontSize: 16 },
  input: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.navy,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: 12,
  },
  rowLabel: { fontFamily: fonts.bodyMedium, color: colors.navy, fontSize: 15 },
  rowValue: { fontFamily: fonts.bodyBold, color: colors.navy, fontSize: 15 },
  hint: { fontFamily: fonts.body, color: colors.muted, fontSize: 12, marginTop: 2 },
  compliance: { paddingVertical: spacing.md, gap: 4 },
  complianceText: { fontFamily: fonts.body, fontSize: 11, color: colors.muted, lineHeight: 16 },
  site: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.teal, marginTop: 4 },
  loading: { paddingVertical: 24, alignItems: "center", gap: 10 },
});
