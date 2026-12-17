export interface SignedUploadOptions {
  onProgress?: (percent: number) => void;
}

interface CloudinarySignatureResponse {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  uploadPreset: string;
  folder: string;
}

async function requestSignature(folder: string): Promise<CloudinarySignatureResponse> {
  const res = await fetch("/api/cloudinary/sign", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ folder }),
  });
  if (!res.ok) {
    let message = "Image upload is not configured.";
    try {
      const body = await res.json();
      if (typeof body.error === "string") message = body.error;
    } catch {
      // Ignore malformed error response.
    }
    throw new Error(message);
  }
  return res.json() as Promise<CloudinarySignatureResponse>;
}

export async function uploadToCloudinarySigned(
  file: File,
  folder: string,
  options: SignedUploadOptions = {},
): Promise<{ secureUrl: string }> {
  const signature = await requestSignature(folder);
  const fd = new FormData();
  fd.append("file", file);
  fd.append("api_key", signature.apiKey);
  fd.append("timestamp", String(signature.timestamp));
  fd.append("signature", signature.signature);
  fd.append("upload_preset", signature.uploadPreset);
  fd.append("folder", signature.folder);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable && options.onProgress) {
        options.onProgress(Math.round((event.loaded / event.total) * 100));
      }
    });
    xhr.addEventListener("load", () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(`Upload failed (HTTP ${xhr.status})`));
        return;
      }
      try {
        const json = JSON.parse(xhr.responseText);
        if (typeof json.secure_url !== "string") throw new Error("Missing secure URL");
        resolve({ secureUrl: json.secure_url });
      } catch {
        reject(new Error("Upload failed (bad response)."));
      }
    });
    xhr.addEventListener("error", () => reject(new Error("Network failure during upload.")));
    xhr.open("POST", `https://api.cloudinary.com/v1_1/${signature.cloudName}/image/upload`, true);
    xhr.send(fd);
  });
}
