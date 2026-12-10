import React from "react";
import { Pressable, StyleSheet, Text, View, Alert } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Page, PrimaryButton, SecondaryButton } from "@/src/components/ui";
import { useAuth } from "@/src/providers/AuthProvider";
import { colors, radii, spacing } from "@/src/theme";

function MenuRow({
  icon,
  title,
  subtitle,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  title: string;
  subtitle?: string;
  onPress: () => void;
}) {
  return (
    <Pressable style={styles.menuRow} onPress={onPress}>
      <View style={styles.menuIcon}><Ionicons name={icon} size={19} color={colors.primary} /></View>
      <View style={styles.menuCopy}>
        <Text style={styles.menuTitle}>{title}</Text>
        {subtitle ? <Text style={styles.menuSubtitle}>{subtitle}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={17} color={colors.subtle} />
    </Pressable>
  );
}

export default function AccountScreen() {
  const { user, profile, isSignedIn, loading, signOut } = useAuth();
  const displayName = profile?.name || user?.user_metadata?.full_name || user?.email?.split("@")[0] || "Citiviser member";
  const isHost = Boolean(profile?.isHost || profile?.role === "host" || profile?.role === "admin");

  async function handleSignOut() {
    try {
      await signOut();
    } catch (error) {
      Alert.alert("Could not sign out", error instanceof Error ? error.message : "Please retry.");
    }
  }

  return (
    <Page contentStyle={styles.page}>
      <View style={styles.heading}>
        <Text style={styles.kicker}>YOUR ACCOUNT</Text>
        <Text style={styles.title}>Account</Text>
        <Text style={styles.subtitle}>Manage your Citiviser identity and activity.</Text>
      </View>

      {isSignedIn ? (
        <>
          <View style={styles.profileCard}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{displayName.slice(0, 1).toUpperCase()}</Text>
            </View>
            <View style={styles.profileCopy}>
              <Text style={styles.profileName} numberOfLines={1}>{displayName}</Text>
              <Text style={styles.profileEmail} numberOfLines={1}>{profile?.email || user?.email}</Text>
              <View style={styles.memberPill}>
                <Ionicons name="checkmark-circle" size={12} color={colors.success} />
                <Text style={styles.memberText}>
                  {profile?.emailVerified ? "Email verified" : "Citiviser account"}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.menuCard}>
            <MenuRow icon="receipt-outline" title="Requests & bookings" subtitle="Quotes, UTRs and confirmations" onPress={() => router.push("/(tabs)/requests")} />
            <View style={styles.divider} />
            <MenuRow icon="notifications-outline" title="Notifications" subtitle="Updates from hosts and Citiviser" onPress={() => router.push("/notifications")} />
            <View style={styles.divider} />
            <MenuRow icon="chatbubbles-outline" title="Ask Civi" subtitle="Help with spaces and the booking process" onPress={() => router.push("/civi")} />
            {isHost ? (
              <>
                <View style={styles.divider} />
                <MenuRow icon="business-outline" title="Host workspace" subtitle="Respond to guest inquiries and verify payment" onPress={() => router.push("/host")} />
              </>
            ) : null}
          </View>

          <View style={styles.menuCard}>
            <MenuRow icon="help-circle-outline" title="How Citiviser works" subtitle="Quotes, direct UPI and payment verification" onPress={() => router.push("/help")} />
            <View style={styles.divider} />
            <MenuRow icon="shield-checkmark-outline" title="Privacy & trust" subtitle="How account and booking data are used" onPress={() => router.push("/help")} />
          </View>

          <SecondaryButton title="Sign out" icon="log-out-outline" onPress={() => void handleSignOut()} />
        </>
      ) : (
        <View style={styles.signedOutCard}>
          <View style={styles.avatarLarge}>
            <Ionicons name="person-outline" size={30} color={colors.primary} />
          </View>
          <Text style={styles.signedOutTitle}>Sign in to manage your bookings</Text>
          <Text style={styles.signedOutText}>
            You can explore venues and send an inquiry without an account. Sign in when you are ready to manage quotes and payment proofs.
          </Text>
          <PrimaryButton title="Sign in" onPress={() => router.push("/auth/login")} />
          <SecondaryButton title="Create an account" onPress={() => router.push("/auth/signup")} />
        </View>
      )}

      <View style={styles.footer}>
        <Text style={styles.footerBrand}>Citiviser</Text>
        <Text style={styles.footerTagline}>Book Better with Citiviser</Text>
        <Text style={styles.footerNote}>Citiviser does not process or hold booking payments. Guests pay hosts directly.</Text>
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  page: { paddingTop: spacing.md, gap: spacing.lg },
  heading: { gap: 5 },
  kicker: { color: colors.orange, fontSize: 10, fontWeight: "900", letterSpacing: 1.1 },
  title: { color: colors.navy, fontSize: 27, fontWeight: "900", letterSpacing: -0.7 },
  subtitle: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  profileCard: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, borderRadius: radii.lg, padding: 16, flexDirection: "row", alignItems: "center", gap: 13 },
  avatar: { width: 58, height: 58, borderRadius: 20, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 24, color: colors.primary, fontWeight: "900" },
  profileCopy: { flex: 1, gap: 4 },
  profileName: { color: colors.navy, fontSize: 16, fontWeight: "900" },
  profileEmail: { color: colors.muted, fontSize: 12 },
  memberPill: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 3 },
  memberText: { color: colors.success, fontSize: 10, fontWeight: "800" },
  menuCard: { backgroundColor: colors.white, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14 },
  menuRow: { minHeight: 66, flexDirection: "row", alignItems: "center", gap: 12 },
  menuIcon: { width: 38, height: 38, borderRadius: 13, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  menuCopy: { flex: 1, gap: 3 },
  menuTitle: { fontSize: 13, color: colors.navy, fontWeight: "800" },
  menuSubtitle: { fontSize: 11, color: colors.muted },
  divider: { height: 1, backgroundColor: colors.border, marginLeft: 50 },
  signedOutCard: { backgroundColor: colors.white, padding: 22, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.border, alignItems: "center", gap: 12 },
  avatarLarge: { width: 72, height: 72, borderRadius: 24, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  signedOutTitle: { fontSize: 18, fontWeight: "900", color: colors.navy, textAlign: "center" },
  signedOutText: { fontSize: 13, lineHeight: 20, color: colors.muted, textAlign: "center", marginBottom: 4 },
  footer: { alignItems: "center", gap: 4, paddingVertical: 8 },
  footerBrand: { color: colors.navy, fontSize: 19, fontWeight: "900" },
  footerTagline: { color: colors.primary, fontSize: 11, fontWeight: "700" },
  footerNote: { color: colors.muted, fontSize: 10, textAlign: "center", lineHeight: 16, marginTop: 6 },
});
