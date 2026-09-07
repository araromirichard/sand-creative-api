import { v2 as cloudinary } from "cloudinary";
import { env, mediaConfigured } from "../env.js";
import { AppError } from "./http.js";

if (mediaConfigured) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

export interface SignedUpload {
  timestamp: number;
  signature: string;
  apiKey: string;
  cloudName: string;
  folder: string;
  uploadUrl: string;
}

/**
 * Produce a signed payload the browser uses to upload directly to Cloudinary,
 * so image bytes never pass through this API.
 */
export function signUpload(folderSuffix?: string): SignedUpload {
  if (!mediaConfigured) {
    throw new AppError(503, "Media uploads are not configured (missing Cloudinary credentials).", {
      code: "MEDIA_NOT_CONFIGURED",
    });
  }
  const folder = folderSuffix
    ? `${env.CLOUDINARY_UPLOAD_FOLDER}/${folderSuffix}`
    : env.CLOUDINARY_UPLOAD_FOLDER;
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = cloudinary.utils.api_sign_request(
    { timestamp, folder },
    env.CLOUDINARY_API_SECRET as string,
  );
  return {
    timestamp,
    signature,
    apiKey: env.CLOUDINARY_API_KEY as string,
    cloudName: env.CLOUDINARY_CLOUD_NAME as string,
    folder,
    uploadUrl: `https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/auto/upload`,
  };
}

export async function destroyAsset(publicId: string | null | undefined): Promise<void> {
  if (!publicId || !mediaConfigured) return;
  try {
    await cloudinary.uploader.destroy(publicId, { invalidate: true });
  } catch (err) {
    console.warn(`[cloudinary] failed to destroy ${publicId}:`, err);
  }
}
