import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Page, SectionTitle, VenueCard } from "@/src/components/ui";
import { apiRequest } from "@/src/lib/api";
import { colors, radii, spacing } from "@/src/theme";
import type { Venue } from "@/src/types";

const CATEGORIES = [
  { label: "Banquet halls", value: "Banquet Hall", icon: "wine-outline" as const },
  { label: "Farmhouses", value: "Farmhouse", icon: "leaf-outline" as const },
  { label: "Resorts", value: "Resort", icon: "sunny-outline" as const },
  { label: "Marriage gardens", value: "Marriage Garden", icon: "flower-outline" as const },
  { label: "Conference rooms", value: "Conference Room", icon: "briefcase-outline" as const },
  { label: "Stays", value: "Homestay", icon: "bed-outline" as const },
];

export default function HomeScreen() {
  const [venues, setVenues] = useState<Venue[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const result = await apiRequest<{ venues: Venue[] }>("/api/venues?limit=50");
      setVenues(result.venues ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load listings.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const featured = venues.filter((venue) => venue.featured).slice(0, 8);
  const visible = featured.length > 0 ? featured : venues.slice(0, 8);

  return (
    <Page contentStyle={styles.page}>
      <View style={styles.topBar}>
        <View>
          <Text style={styles.brand}>Citiviser<Text style={styles.brandDot}>.</Text></Text>
          <Text style={styles.tagline}>Book Better with Citiviser</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open notifications"
          style={styles.iconButton}
          onPress={() => router.push("/notifications")}
        >
          <Ionicons name="notifications-outline" size={22} color={colors.navy} />
        </Pressable>
      </View>

      <View style={styles.hero}>
        <View style={styles.heroKicker}>
          <View style={styles.heroDot} />
          <Text style={styles.heroKickerText}>EVENT VENUES & STAYS</Text>
        </View>
        <Text style={styles.heroTitle}>Find a place for your next big moment.</Text>
        <Text style={styles.heroCopy}>
          Explore published listings, request a host quote and coordinate directly.
        </Text>
        <Pressable
          style={styles.searchBox}
          onPress={() => router.push("/(tabs)/explore")}
          accessibilityRole="button"
        >
          <Ionicons name="search" size={20} color={colors.primary} />
          <Text style={styles.searchPlaceholder}>City, venue or occasion</Text>
          <View style={styles.searchArrow}>
            <Ionicons name="arrow-forward" color={colors.white} size={16} />
          </View>
        </Pressable>
        <View style={styles.heroFooter}>
          <Ionicons name="shield-checkmark-outline" size={14} color="#D8E9F8" />
          <Text style={styles.heroFooterText}>Zero booking commission · Direct host UPI</Text>
        </View>
      </View>

      <View style={styles.section}>
        <SectionTitle title="Explore by space" action="See all" onAction={() => router.push("/(tabs)/explore")} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryRow}>
          {CATEGORIES.map((category) => (
            <Pressable
              key={category.value}
              style={styles.category}
              onPress={() => router.push({ pathname: "/(tabs)/explore", params: { category: category.value } })}
            >
              <View style={styles.categoryIcon}>
                <Ionicons name={category.icon} size={21} color={colors.primary} />
              </View>
              <Text style={styles.categoryLabel}>{category.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <View style={styles.section}>
        <SectionTitle
          title={featured.length > 0 ? "Featured listings" : "Recently published"}
          action="Explore"
          onAction={() => router.push("/(tabs)/explore")}
        />
        {loading ? (
          <View style={styles.loading}><ActivityIndicator color={colors.primary} /></View>
        ) : error ? (
          <Pressable onPress={() => void load(true)} style={styles.retry}>
            <Ionicons name="refresh" size={18} color={colors.primary} />
            <Text style={styles.retryText}>{error} · Tap to retry</Text>
          </Pressable>
        ) : visible.length === 0 ? (
          <View style={styles.noInventory}>
            <Ionicons name="business-outline" size={26} color={colors.primary} />
            <Text style={styles.noInventoryTitle}>New spaces are being added</Text>
            <Text style={styles.noInventoryCopy}>
              There are no published listings to show right now. Check again soon or search another city.
            </Text>
          </View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.venueRow}>
            {visible.map((venue) => (
              <VenueCard
                key={venue.id}
                venue={venue}
                onPress={() => router.push({ pathname: "/venue/[id]", params: { id: venue.id } })}
              />
            ))}
          </ScrollView>
        )}
      </View>

      <View style={styles.howItWorks}>
        <Text style={styles.howKicker}>HOW CITIVISER WORKS</Text>
        <Text style={styles.howTitle}>A clearer way to book.</Text>
        <View style={styles.step}>
          <View style={styles.stepIcon}><Ionicons name="search-outline" size={19} color={colors.primary} /></View>
          <View style={styles.stepText}><Text style={styles.stepTitle}>Discover a space</Text><Text style={styles.stepCopy}>Browse published venues and stays.</Text></View>
        </View>
        <View style={styles.step}>
          <View style={styles.stepIcon}><Ionicons name="chatbubble-ellipses-outline" size={19} color={colors.primary} /></View>
          <View style={styles.stepText}><Text style={styles.stepTitle}>Request a host quote</Text><Text style={styles.stepCopy}>Share your date and requirements.</Text></View>
        </View>
        <View style={styles.step}>
          <View style={styles.stepIcon}><Ionicons name="wallet-outline" size={19} color={colors.primary} /></View>
          <View style={styles.stepText}><Text style={styles.stepTitle}>Pay the host directly</Text><Text style={styles.stepCopy}>Use UPI, then submit your UTR for host verification.</Text></View>
        </View>
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  page: { paddingTop: spacing.sm, gap: spacing.xl },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brand: { color: colors.navy, fontSize: 24, fontWeight: "900", letterSpacing: -1 },
  brandDot: { color: colors.orange },
  tagline: { color: colors.muted, fontSize: 11, fontWeight: "600", marginTop: 1 },
  iconButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: radii.pill, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  hero: { backgroundColor: colors.navy, borderRadius: radii.xl, padding: 22, overflow: "hidden", gap: 12 },
  heroKicker: { flexDirection: "row", alignItems: "center", gap: 8 },
  heroDot: { width: 7, height: 7, borderRadius: 7, backgroundColor: colors.orange },
  heroKickerText: { color: "#B9D0E5", fontSize: 10, letterSpacing: 1.2, fontWeight: "900" },
  heroTitle: { color: colors.white, fontSize: 29, lineHeight: 35, fontWeight: "900", letterSpacing: -0.8, maxWidth: 300 },
  heroCopy: { color: "#C6D6E5", fontSize: 13, lineHeight: 20, maxWidth: 310 },
  searchBox: { backgroundColor: colors.white, minHeight: 58, borderRadius: radii.md, padding: 8, paddingLeft: 15, flexDirection: "row", alignItems: "center", gap: 10, marginTop: 4 },
  searchPlaceholder: { color: colors.muted, fontSize: 13, flex: 1, fontWeight: "600" },
  searchArrow: { width: 42, height: 42, borderRadius: 13, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  heroFooter: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 1 },
  heroFooterText: { color: "#D8E9F8", fontSize: 11, fontWeight: "600" },
  section: { gap: 14 },
  categoryRow: { gap: 12, paddingRight: 8 },
  category: { width: 94, alignItems: "center", gap: 7 },
  categoryIcon: { width: 60, height: 60, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: colors.primarySoft },
  categoryLabel: { color: colors.navy, fontSize: 11, fontWeight: "700", textAlign: "center" },
  loading: { height: 140, alignItems: "center", justifyContent: "center" },
  retry: { backgroundColor: colors.white, borderRadius: radii.md, padding: 16, flexDirection: "row", alignItems: "center", gap: 10 },
  retryText: { color: colors.muted, fontSize: 12, flex: 1, lineHeight: 18 },
  noInventory: { backgroundColor: colors.white, borderRadius: radii.md, padding: 22, alignItems: "center", gap: 8, borderWidth: 1, borderColor: colors.border },
  noInventoryTitle: { color: colors.navy, fontWeight: "800", fontSize: 15 },
  noInventoryCopy: { color: colors.muted, textAlign: "center", fontSize: 12, lineHeight: 18 },
  venueRow: { gap: 12, paddingRight: 8 },
  howItWorks: { backgroundColor: colors.white, borderRadius: radii.xl, padding: 20, gap: 15, borderWidth: 1, borderColor: colors.border },
  howKicker: { color: colors.orange, fontSize: 10, fontWeight: "900", letterSpacing: 1.2 },
  howTitle: { color: colors.navy, fontSize: 21, fontWeight: "900", letterSpacing: -0.4 },
  step: { flexDirection: "row", alignItems: "center", gap: 12 },
  stepIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  stepText: { flex: 1, gap: 2 },
  stepTitle: { color: colors.navy, fontSize: 13, fontWeight: "800" },
  stepCopy: { color: colors.muted, fontSize: 12, lineHeight: 17 },
});
