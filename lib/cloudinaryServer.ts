import "server-only";
import { createHash } from "node:crypto";

const DEFAULT_SIGNED_UPLOAD_PRESET = "citiviser_signed_uploads";
const FOLDER_PATTERN = /^citiviser\/[a-zA-Z0-9/_-]+$/;

export interface CloudinarySignature {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  uploadPreset: string;
  folder: string;
}

function getCloudinaryCloudName(): string | null {
  return process.env.CLOUDINARY_CLOUD_NAME || process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || null;
}

export function normalizeCloudinaryFolder(folder: unknown): string | null {
  if (typeof folder !== "string") return null;
  const trimmed = folder.trim().replace(/\/+$/, "");
  if (!FOLDER_PATTERN.test(trimmed) || trimmed.includes("..") || trimmed.length > 200) {
    return null;
  }
  return trimmed;
}

export function createCloudinarySignature(folderInput: unknown): CloudinarySignature | null {
  const cloudName = getCloudinaryCloudName();
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  const folder = normalizeCloudinaryFolder(folderInput);
  if (!cloudName || !apiKey || !apiSecret || !folder) return null;

  const uploadPreset = process.env.CLOUDINARY_UPLOAD_PRESET || DEFAULT_SIGNED_UPLOAD_PRESET;
  const timestamp = Math.floor(Date.now() / 1000);
  const paramsToSign = `folder=${folder}&timestamp=${timestamp}&upload_preset=${uploadPreset}`;
  const signature = createHash("sha1").update(`${paramsToSign}${apiSecret}`).digest("hex");

  return { cloudName, apiKey, timestamp, signature, uploadPreset, folder };
}

export async function uploadToCloudinarySignedServer(
  file: File,
  folderInput: unknown,
): Promise<string | null> {
  const signature = createCloudinarySignature(folderInput);
  if (!signature) return null;

  const body = new FormData();
  body.append("file", file);
  body.append("api_key", signature.apiKey);
  body.append("timestamp", String(signature.timestamp));
  body.append("signature", signature.signature);
  body.append("upload_preset", signature.uploadPreset);
  body.append("folder", signature.folder);

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${signature.cloudName}/image/upload`,
    { method: "POST", body },
  );
  if (!res.ok) return null;
  const json = await res.json();
  return typeof json.secure_url === "string" ? json.secure_url : null;
}
