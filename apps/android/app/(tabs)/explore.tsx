import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { EmptyState, Page, VenueCard } from "@/src/components/ui";
import { apiRequest } from "@/src/lib/api";
import { colors, radii, spacing } from "@/src/theme";
import type { Venue } from "@/src/types";

const CATEGORIES = [
  "All",
  "Banquet Hall",
  "Farmhouse",
  "Resort",
  "Conference Room",
  "Marriage Garden",
  "Homestay",
  "Rooftop",
  "Lawn",
  "Hotel",
];

export default function ExploreScreen() {
  const params = useLocalSearchParams<{ category?: string }>();
  const initialCategory = params.category && CATEGORIES.includes(params.category) ? params.category : "All";
  const [venues, setVenues] = useState<Venue[]>([]);
  const [category, setCategory] = useState(initialCategory);
  const [cityInput, setCityInput] = useState("");
  const [activeCity, setActiveCity] = useState("");
  const [keyword, setKeyword] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const query = new URLSearchParams({ limit: "50" });
      if (activeCity) query.set("city", activeCity);
      if (category !== "All") query.set("category", category);
      const result = await apiRequest<{ venues: Venue[] }>(`/api/venues?${query.toString()}`);
      setVenues(result.venues ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load listings.");
    } finally {
      setLoading(false);
    }
  }, [activeCity, category]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (params.category && CATEGORIES.includes(params.category)) setCategory(params.category);
  }, [params.category]);

  const filtered = useMemo(() => {
    const term = keyword.trim().toLowerCase();
    if (!term) return venues;
    return venues.filter((venue) =>
      [venue.propertyName, venue.city, venue.propertyType, venue.state]
        .some((value) => value?.toLowerCase().includes(term)),
    );
  }, [venues, keyword]);

  return (
    <Page contentStyle={styles.page}>
      <View style={styles.heading}>
        <Text style={styles.kicker}>CITIVISER DIRECTORY</Text>
        <Text style={styles.title}>Explore spaces</Text>
        <Text style={styles.subtitle}>Find published event venues and stays across India.</Text>
      </View>

      <View style={styles.searchCard}>
        <View style={styles.searchRow}>
          <Ionicons name="search-outline" size={20} color={colors.primary} />
          <TextInput
            style={styles.searchInput}
            value={keyword}
            onChangeText={setKeyword}
            placeholder="Search venue, category or city"
            placeholderTextColor={colors.subtle}
            returnKeyType="search"
          />
          {keyword.length > 0 ? (
            <Pressable onPress={() => setKeyword("")} hitSlop={8}>
              <Ionicons name="close-circle" color={colors.subtle} size={18} />
            </Pressable>
          ) : null}
        </View>
        <View style={styles.cityRow}>
          <View style={styles.cityInputWrap}>
            <Ionicons name="location-outline" size={17} color={colors.muted} />
            <TextInput
              style={styles.cityInput}
              value={cityInput}
              onChangeText={setCityInput}
              placeholder="Filter by city"
              placeholderTextColor={colors.subtle}
              autoCapitalize="words"
              returnKeyType="search"
              onSubmitEditing={() => setActiveCity(cityInput.trim())}
            />
          </View>
          <Pressable style={styles.cityButton} onPress={() => setActiveCity(cityInput.trim())}>
            <Text style={styles.cityButtonText}>Apply</Text>
          </Pressable>
        </View>
        {activeCity ? (
          <Pressable style={styles.clearCity} onPress={() => { setActiveCity(""); setCityInput(""); }}>
            <Text style={styles.clearCityText}>Showing {activeCity} · Clear</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.filterSection}>
        <Text style={styles.filterTitle}>Space type</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {CATEGORIES.map((item) => {
            const selected = category === item;
            return (
              <Pressable
                key={item}
                onPress={() => setCategory(item)}
                style={[styles.filterChip, selected && styles.filterChipActive]}
              >
                <Text style={[styles.filterText, selected && styles.filterTextActive]}>
                  {item === "All" ? "All spaces" : item}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <View style={styles.resultsHead}>
        <View>
          <Text style={styles.resultsTitle}>Available listings</Text>
          <Text style={styles.resultsCount}>{loading ? "Updating…" : `${filtered.length} published listing${filtered.length === 1 ? "" : "s"}`}</Text>
        </View>
        <Pressable onPress={() => void load()} style={styles.refreshButton}>
          <Ionicons name="refresh" size={17} color={colors.primary} />
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.loading}><ActivityIndicator color={colors.primary} /></View>
      ) : error ? (
        <EmptyState
          icon="cloud-offline-outline"
          title="Listings are unavailable"
          message={error}
          action="Try again"
          onAction={() => void load()}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="search-outline"
          title="No matching listings"
          message="Try another city or space type. We only show listings currently published on Citiviser."
          action="Clear filters"
          onAction={() => { setCategory("All"); setKeyword(""); setCityInput(""); setActiveCity(""); }}
        />
      ) : (
        <View style={styles.list}>
          {filtered.map((venue) => (
            <VenueCard
              key={venue.id}
              venue={venue}
              compact
              onPress={() => router.push({ pathname: "/venue/[id]", params: { id: venue.id } })}
            />
          ))}
        </View>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  page: { paddingTop: spacing.md, gap: spacing.lg },
  heading: { gap: 5 },
  kicker: { color: colors.orange, fontSize: 10, fontWeight: "900", letterSpacing: 1.2 },
  title: { color: colors.navy, fontSize: 28, fontWeight: "900", letterSpacing: -0.7 },
  subtitle: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  searchCard: { backgroundColor: colors.white, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 11 },
  searchRow: { minHeight: 45, flexDirection: "row", alignItems: "center", gap: 9 },
  searchInput: { color: colors.text, fontSize: 14, flex: 1, paddingVertical: 7 },
  cityRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  cityInputWrap: { flex: 1, minHeight: 44, borderRadius: 12, backgroundColor: colors.surfaceAlt, paddingHorizontal: 11, flexDirection: "row", alignItems: "center", gap: 7 },
  cityInput: { flex: 1, color: colors.text, fontSize: 13, paddingVertical: 7 },
  cityButton: { backgroundColor: colors.primarySoft, borderRadius: 12, paddingHorizontal: 15, paddingVertical: 13 },
  cityButtonText: { color: colors.primary, fontWeight: "800", fontSize: 12 },
  clearCity: { alignSelf: "flex-start" },
  clearCityText: { color: colors.primary, fontSize: 11, fontWeight: "700" },
  filterSection: { gap: 9 },
  filterTitle: { fontSize: 13, color: colors.navy, fontWeight: "800" },
  filterRow: { gap: 8, paddingRight: 8 },
  filterChip: { borderRadius: radii.pill, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  filterChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  filterText: { color: colors.muted, fontSize: 11, fontWeight: "700" },
  filterTextActive: { color: colors.white },
  resultsHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  resultsTitle: { color: colors.navy, fontWeight: "900", fontSize: 17 },
  resultsCount: { color: colors.muted, fontSize: 11, marginTop: 2 },
  refreshButton: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  loading: { height: 160, alignItems: "center", justifyContent: "center" },
  list: { gap: 12 },
});
