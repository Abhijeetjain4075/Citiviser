import { secureStorage } from "@/src/lib/secureStorage";

const STORAGE_KEY = "citiviser.local-inquiry-references.v1";

export type LocalInquiryReference = {
  id: string;
  venueId: string;
  venueName: string;
  eventDate: string;
  createdAt: string;
};

export async function getLocalInquiries(): Promise<LocalInquiryReference[]> {
  const raw = await secureStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is LocalInquiryReference =>
      !!item &&
      typeof item === "object" &&
      typeof (item as LocalInquiryReference).id === "string" &&
      typeof (item as LocalInquiryReference).venueId === "string" &&
      typeof (item as LocalInquiryReference).venueName === "string" &&
      typeof (item as LocalInquiryReference).eventDate === "string" &&
      typeof (item as LocalInquiryReference).createdAt === "string",
    );
  } catch {
    return [];
  }
}

export async function saveLocalInquiry(
  reference: Omit<LocalInquiryReference, "createdAt">,
): Promise<void> {
  const current = await getLocalInquiries();
  const next: LocalInquiryReference[] = [
    {
      ...reference,
      createdAt: new Date().toISOString(),
    },
    ...current.filter((item) => item.id !== reference.id),
  ].slice(0, 30);
  await secureStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}

export async function removeLocalInquiry(id: string): Promise<void> {
  const current = await getLocalInquiries();
  await secureStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(current.filter((item) => item.id !== id)),
  );
}
