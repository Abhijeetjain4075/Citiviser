import React from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { colors, radii, spacing } from "@/src/theme";
import type { Venue } from "@/src/types";

export function Page({
  children,
  contentStyle,
}: React.PropsWithChildren<{ contentStyle?: ViewStyle }>) {
  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.pageContent, contentStyle]}
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function SectionTitle({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action && onAction ? (
        <Pressable onPress={onAction} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.sectionAction}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function PrimaryButton({
  title,
  onPress,
  disabled,
  loading,
  icon,
  style,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  icon?: React.ComponentProps<typeof Ionicons>["name"];
  style?: ViewStyle;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.primaryButton,
        (disabled || loading) && styles.buttonDisabled,
        pressed && !disabled && !loading && styles.buttonPressed,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={colors.white} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={18} color={colors.white} /> : null}
          <Text style={styles.primaryButtonText}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function SecondaryButton({
  title,
  onPress,
  disabled,
  icon,
  style,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  icon?: React.ComponentProps<typeof Ionicons>["name"];
  style?: ViewStyle;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.secondaryButton,
        disabled && styles.buttonDisabled,
        pressed && !disabled && styles.secondaryPressed,
        style,
      ]}
    >
      {icon ? <Ionicons name={icon} size={18} color={colors.primary} /> : null}
      <Text style={styles.secondaryButtonText}>{title}</Text>
    </Pressable>
  );
}

export function TextField({
  label,
  error,
  helper,
  ...inputProps
}: TextInputProps & { label: string; error?: string; helper?: string }) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.subtle}
        style={[
          styles.input,
          inputProps.multiline && styles.multilineInput,
          error && styles.inputError,
        ]}
        {...inputProps}
      />
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      {!error && helper ? <Text style={styles.helperText}>{helper}</Text> : null}
    </View>
  );
}

export function VenueCard({
  venue,
  onPress,
  compact = false,
}: {
  venue: Venue;
  onPress: () => void;
  compact?: boolean;
}) {
  const image = venue.coverImage || venue.images?.[0] || null;
  const price = Number(venue.price);
  const hasPrice = Number.isFinite(price) && price > 0;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.venueCard, compact && styles.venueCompact, pressed && styles.cardPressed]}
    >
      <View style={[styles.venueImageWrap, compact && styles.venueCompactImage]}>
        {image ? (
          <Image
            source={{ uri: image }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={180}
          />
        ) : (
          <View style={styles.imagePlaceholder}>
            <Ionicons name="business-outline" size={34} color={colors.primary} />
          </View>
        )}
        {venue.featured ? (
          <View style={styles.featuredTag}>
            <Ionicons name="sparkles" size={11} color={colors.orange} />
            <Text style={styles.featuredText}>Featured</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.venueInfo}>
        <Text style={styles.venueName} numberOfLines={1}>{venue.propertyName}</Text>
        <Text style={styles.venueMeta} numberOfLines={1}>
          {[venue.propertyType, venue.city].filter(Boolean).join(" · ") || "Details available on request"}
        </Text>
        <View style={styles.venueBottom}>
          <Text style={styles.venuePrice}>
            {hasPrice ? `₹${Math.round(price).toLocaleString("en-IN")}` : "Request a quote"}
          </Text>
          {hasPrice && venue.priceUnit ? (
            <Text style={styles.venueUnit}>/{venue.priceUnit}</Text>
          ) : null}
          <Ionicons name="chevron-forward" size={16} color={colors.subtle} />
        </View>
      </View>
    </Pressable>
  );
}

const statusStyles: Record<string, { label: string; bg: string; fg: string }> = {
  new: { label: "New inquiry", bg: colors.primarySoft, fg: colors.primary },
  pinged: { label: "Host notified", bg: colors.primarySoft, fg: colors.primary },
  quoted: { label: "Quote received", bg: colors.successSoft, fg: colors.success },
  pending_utr: { label: "Payment proof submitted", bg: colors.warningSoft, fg: colors.warning },
  utr_submitted: { label: "Awaiting host verification", bg: colors.warningSoft, fg: colors.warning },
  accepted: { label: "Accepted", bg: colors.successSoft, fg: colors.success },
  confirmed: { label: "Confirmed by host", bg: colors.successSoft, fg: colors.success },
  completed: { label: "Completed", bg: colors.surfaceAlt, fg: colors.muted },
  rejected: { label: "Not accepted", bg: colors.dangerSoft, fg: colors.danger },
  cancelled: { label: "Cancelled", bg: colors.surfaceAlt, fg: colors.muted },
  expired: { label: "Expired", bg: colors.surfaceAlt, fg: colors.muted },
  archived: { label: "Archived", bg: colors.surfaceAlt, fg: colors.muted },
  paid: { label: "Payment recorded", bg: colors.warningSoft, fg: colors.warning },
  slot_locked: { label: "Slot reserved pending payment", bg: colors.warningSoft, fg: colors.warning },
  refunded: { label: "Refunded", bg: colors.surfaceAlt, fg: colors.muted },
};

export function StatusPill({ status }: { status: string }) {
  const value = statusStyles[status] ?? { label: status.replace(/_/g, " "), bg: colors.surfaceAlt, fg: colors.muted };
  return (
    <View style={[styles.statusPill, { backgroundColor: value.bg }]}>
      <Text style={[styles.statusText, { color: value.fg }]}>{value.label}</Text>
    </View>
  );
}

export function EmptyState({
  icon = "calendar-outline",
  title,
  message,
  action,
  onAction,
}: {
  icon?: React.ComponentProps<typeof Ionicons>["name"];
  title: string;
  message: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.emptyState}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={28} color={colors.primary} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyMessage}>{message}</Text>
      {action && onAction ? <SecondaryButton title={action} onPress={onAction} /> : null}
    </View>
  );
}

export function formatINR(value: string | number | null | undefined): string {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return "Not provided";
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  pageContent: { paddingHorizontal: spacing.lg, paddingBottom: 30, gap: spacing.lg },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 2 },
  sectionTitle: { fontSize: 18, fontWeight: "800", color: colors.navy, letterSpacing: -0.3 },
  sectionAction: { color: colors.primary, fontSize: 13, fontWeight: "700" },
  primaryButton: {
    minHeight: 52, borderRadius: radii.md, backgroundColor: colors.primary,
    paddingHorizontal: 18, paddingVertical: 14, flexDirection: "row",
    alignItems: "center", justifyContent: "center", gap: 8,
  },
  primaryButtonText: { color: colors.white, fontSize: 15, fontWeight: "800" },
  secondaryButton: {
    minHeight: 48, borderRadius: radii.md, borderWidth: 1,
    borderColor: "#C9D9EB", backgroundColor: colors.white,
    paddingHorizontal: 16, paddingVertical: 12, flexDirection: "row",
    alignItems: "center", justifyContent: "center", gap: 8,
  },
  secondaryButtonText: { color: colors.primary, fontSize: 14, fontWeight: "800" },
  buttonDisabled: { opacity: 0.48 },
  buttonPressed: { opacity: 0.88, transform: [{ scale: 0.99 }] },
  secondaryPressed: { backgroundColor: colors.primarySoft },
  fieldWrap: { gap: 7 },
  fieldLabel: { color: colors.navy, fontWeight: "800", fontSize: 13 },
  input: {
    backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border,
    borderRadius: radii.md, paddingHorizontal: 14, paddingVertical: 13,
    fontSize: 15, color: colors.text, minHeight: 50,
  },
  multilineInput: { minHeight: 104, textAlignVertical: "top" },
  inputError: { borderColor: colors.danger },
  errorText: { fontSize: 12, color: colors.danger, fontWeight: "600" },
  helperText: { fontSize: 12, color: colors.muted, lineHeight: 17 },
  venueCard: {
    width: 254, borderRadius: radii.lg, backgroundColor: colors.white,
    borderWidth: 1, borderColor: colors.border, overflow: "hidden",
  },
  venueCompact: { width: "100%", flexDirection: "row", minHeight: 122 },
  venueImageWrap: { height: 148, position: "relative", overflow: "hidden", backgroundColor: colors.primarySoft },
  venueCompactImage: { width: 116, height: "100%" },
  imagePlaceholder: { flex: 1, alignItems: "center", justifyContent: "center" },
  featuredTag: {
    position: "absolute", left: 10, top: 10, borderRadius: radii.pill,
    backgroundColor: colors.white, paddingHorizontal: 9, paddingVertical: 5,
    flexDirection: "row", alignItems: "center", gap: 4,
  },
  featuredText: { color: colors.orange, fontSize: 10, fontWeight: "800" },
  venueInfo: { padding: 13, gap: 6, flex: 1 },
  venueName: { color: colors.navy, fontSize: 15, fontWeight: "800" },
  venueMeta: { color: colors.muted, fontSize: 12, fontWeight: "500" },
  venueBottom: { marginTop: 3, flexDirection: "row", alignItems: "center" },
  venuePrice: { color: colors.primary, fontSize: 14, fontWeight: "800" },
  venueUnit: { color: colors.muted, fontSize: 11, marginLeft: 2, flex: 1 },
  statusPill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.pill, alignSelf: "flex-start" },
  statusText: { fontSize: 11, fontWeight: "800" },
  emptyState: {
    paddingVertical: 34, paddingHorizontal: 22, borderRadius: radii.lg,
    backgroundColor: colors.white, alignItems: "center", gap: 12,
    borderWidth: 1, borderColor: colors.border,
  },
  emptyIcon: {
    width: 58, height: 58, borderRadius: radii.pill,
    backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center",
  },
  emptyTitle: { fontSize: 17, fontWeight: "800", color: colors.navy, textAlign: "center" },
  emptyMessage: { fontSize: 13, color: colors.muted, textAlign: "center", lineHeight: 20 },
  cardPressed: { opacity: 0.92 },
});
