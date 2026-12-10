import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Page, PrimaryButton, StatusPill, EmptyState } from "@/src/components/ui";
import { apiRequest } from "@/src/lib/api";
import { getLocalInquiries, removeLocalInquiry, type LocalInquiryReference } from "@/src/lib/localInquiries";
import { useAuth } from "@/src/providers/AuthProvider";
import { colors, radii, spacing } from "@/src/theme";
import type { Booking, Lead } from "@/src/types";

type Tab = "requests" | "bookings";

export default function RequestsScreen() {
  const { session, isSignedIn } = useAuth();
  const [tab, setTab] = useState<Tab>("requests");
  const [leads, setLeads] = useState<Lead[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [localRefs, setLocalRefs] = useState<LocalInquiryReference[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      let refs = await getLocalInquiries();
      if (session?.access_token && refs.length > 0) {
        for (const item of refs) {
          try {
            const result = await apiRequest<{ success: boolean }>(
              `/api/mobile/v1/leads/${encodeURIComponent(item.id)}?action=claim`,
              { method: "POST", body: {}, accessToken: session.access_token },
            );
            if (result.success) await removeLocalInquiry(item.id);
          } catch {
            // Keep the capability reference on-device. A later sign-in can retry.
          }
        }
        refs = await getLocalInquiries();
      }
      setLocalRefs(refs);

      if (session?.access_token) {
        const [leadResult, bookingResult] = await Promise.all([
          apiRequest<{ leads: Lead[] }>("/api/mobile/v1/leads?role=guest", { accessToken: session.access_token }),
          apiRequest<{ bookings: Booking[] }>("/api/bookings?role=guest", { accessToken: session.access_token }),
        ]);
        setLeads(leadResult.leads ?? []);
        setBookings(bookingResult.bookings ?? []);
      } else {
        setLeads([]);
        setBookings([]);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load your requests.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [session?.access_token]);

  useEffect(() => { void load(); }, [load]);

  return (
    <Page contentStyle={styles.page}>
      <View style={styles.heading}>
        <Text style={styles.kicker}>YOUR CITIVISER ACTIVITY</Text>
        <Text style={styles.title}>Requests & bookings</Text>
        <Text style={styles.subtitle}>Follow quotes, payment proofs and host confirmations in one place.</Text>
      </View>

      <View style={styles.tabs}>
        <Pressable onPress={() => setTab("requests")} style={[styles.tab, tab === "requests" && styles.activeTab]}>
          <Text style={[styles.tabText, tab === "requests" && styles.activeTabText]}>Requests</Text>
          <View style={[styles.countPill, tab === "requests" && styles.activeCountPill]}>
            <Text style={[styles.countText, tab === "requests" && styles.activeCountText]}>{leads.length + localRefs.length}</Text>
          </View>
        </Pressable>
        <Pressable onPress={() => setTab("bookings")} style={[styles.tab, tab === "bookings" && styles.activeTab]}>
          <Text style={[styles.tabText, tab === "bookings" && styles.activeTabText]}>Bookings</Text>
          <View style={[styles.countPill, tab === "bookings" && styles.activeCountPill]}>
            <Text style={[styles.countText, tab === "bookings" && styles.activeCountText]}>{bookings.length}</Text>
          </View>
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.loading}><ActivityIndicator color={colors.primary} /></View>
      ) : error ? (
        <EmptyState icon="cloud-offline-outline" title="Could not load activity" message={error} action="Retry" onAction={() => void load(true)} />
      ) : tab === "requests" ? (
        <View style={styles.list}>
          {localRefs.map((item) => (
            <Pressable key={item.id} style={styles.card} onPress={() => router.push({ pathname: "/inquiry/[id]", params: { id: item.id } })}>
              <View style={styles.cardIcon}><Ionicons name="bookmark-outline" size={20} color={colors.primary} /></View>
              <View style={styles.cardText}>
                <Text style={styles.cardTitle} numberOfLines={1}>{item.venueName}</Text>
                <Text style={styles.cardMeta}>Request saved on this device · {item.eventDate}</Text>
                <Text style={styles.capabilityNote}>Local tracking reference</Text>
              </View>
              <Ionicons name="chevron-forward" color={colors.subtle} size={17} />
            </Pressable>
          ))}
          {leads.map((lead) => (
            <Pressable key={lead.id} style={styles.card} onPress={() => router.push({ pathname: "/inquiry/[id]", params: { id: lead.id } })}>
              <View style={styles.cardIcon}><Ionicons name="calendar-outline" size={20} color={colors.primary} /></View>
              <View style={styles.cardText}>
                <Text style={styles.cardTitle} numberOfLines={1}>{lead.venueName || "Venue inquiry"}</Text>
                <Text style={styles.cardMeta}>{lead.eventDate} · {lead.guestCount} guests</Text>
                <StatusPill status={lead.status} />
              </View>
              <Ionicons name="chevron-forward" color={colors.subtle} size={17} />
            </Pressable>
          ))}
          {localRefs.length + leads.length === 0 ? (
            <EmptyState
              icon="document-text-outline"
              title="No requests yet"
              message="When you ask a venue host for a quote, your request will appear here."
              action="Explore venues"
              onAction={() => router.push("/(tabs)/explore")}
            />
          ) : null}
          {!isSignedIn && localRefs.length > 0 ? (
            <View style={styles.signInHint}>
              <Text style={styles.signInHintTitle}>Keep your requests in sync</Text>
              <Text style={styles.signInHintCopy}>Sign in to attach these local requests to your account and access them across devices.</Text>
              <PrimaryButton title="Sign in" onPress={() => router.push("/auth/login")} />
            </View>
          ) : null}
        </View>
      ) : (
        <View style={styles.list}>
          {bookings.map((booking) => (
            <Pressable key={booking.id} style={styles.card} onPress={() => router.push({ pathname: "/booking-detail/[id]", params: { id: booking.id } })}>
              <View style={styles.cardIcon}><Ionicons name="ticket-outline" size={20} color={colors.primary} /></View>
              <View style={styles.cardText}>
                <Text style={styles.cardTitle} numberOfLines={1}>{booking.venueName}</Text>
                <Text style={styles.cardMeta}>{booking.eventDate} · {booking.guestCount} guests</Text>
                <StatusPill status={booking.status} />
              </View>
              <Ionicons name="chevron-forward" color={colors.subtle} size={17} />
            </Pressable>
          ))}
          {bookings.length === 0 ? (
            <EmptyState
              icon="ticket-outline"
              title="No bookings yet"
              message="A booking appears here after you submit payment proof against a host quote."
              action="Explore venues"
              onAction={() => router.push("/(tabs)/explore")}
            />
          ) : null}
          {!isSignedIn ? (
            <View style={styles.signInHint}>
              <Text style={styles.signInHintTitle}>Sign in to view bookings</Text>
              <Text style={styles.signInHintCopy}>Booking records are private to the guest and host.</Text>
              <PrimaryButton title="Sign in" onPress={() => router.push("/auth/login")} />
            </View>
          ) : null}
        </View>
      )}
      <Pressable style={styles.refresh} onPress={() => void load(true)}>
        <Ionicons name="refresh" size={15} color={colors.primary} />
        <Text style={styles.refreshText}>Refresh activity</Text>
      </Pressable>
    </Page>
  );
}

const styles = StyleSheet.create({
  page: { paddingTop: spacing.md, gap: spacing.lg },
  heading: { gap: 5 },
  kicker: { color: colors.orange, fontSize: 10, fontWeight: "900", letterSpacing: 1.1 },
  title: { color: colors.navy, fontSize: 26, fontWeight: "900", letterSpacing: -0.6 },
  subtitle: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  tabs: { flexDirection: "row", backgroundColor: colors.surfaceAlt, borderRadius: 15, padding: 4 },
  tab: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, minHeight: 42, borderRadius: 12 },
  activeTab: { backgroundColor: colors.white, shadowColor: colors.navy, shadowOpacity: 0.07, shadowRadius: 6, elevation: 1 },
  tabText: { color: colors.muted, fontSize: 13, fontWeight: "700" },
  activeTabText: { color: colors.navy },
  countPill: { backgroundColor: "#E2E8F0", paddingHorizontal: 7, paddingVertical: 2, borderRadius: 99 },
  activeCountPill: { backgroundColor: colors.primarySoft },
  countText: { fontSize: 10, color: colors.muted, fontWeight: "800" },
  activeCountText: { color: colors.primary },
  loading: { height: 160, alignItems: "center", justifyContent: "center" },
  list: { gap: 10 },
  card: { minHeight: 84, backgroundColor: colors.white, borderRadius: radii.md, padding: 12, borderWidth: 1, borderColor: colors.border, flexDirection: "row", alignItems: "center", gap: 11 },
  cardIcon: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.primarySoft },
  cardText: { flex: 1, gap: 4 },
  cardTitle: { color: colors.navy, fontSize: 14, fontWeight: "800" },
  cardMeta: { color: colors.muted, fontSize: 11 },
  capabilityNote: { color: colors.primary, fontSize: 10, fontWeight: "800" },
  signInHint: { backgroundColor: colors.primarySoft, borderRadius: radii.lg, padding: 16, gap: 8 },
  signInHintTitle: { color: colors.navy, fontSize: 14, fontWeight: "800" },
  signInHintCopy: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  refresh: { alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6 },
  refreshText: { color: colors.primary, fontSize: 12, fontWeight: "700" },
});
