
import { createUploadthing, type FileRouter } from "uploadthing/next";
import { UploadThingError } from "uploadthing/server";
import {
  ADMIN_SESSION_COOKIE,
  extractCookieFromHeader,
  isValidAdminSession,
} from "@/lib/admin-session";

const f = createUploadthing();

export const ourFileRouter = {
  imageUploader: f({ image: { maxFileSize: "16MB", maxFileCount: 10 } })
    .middleware(async ({ req }) => {
      const sessionCookie = extractCookieFromHeader(req.headers.get("cookie"), ADMIN_SESSION_COOKIE);
      const valid = await isValidAdminSession(sessionCookie);
      if (!valid) {
        throw new UploadThingError("Unauthorized");
      }
      return { userId: "admin" };
    })
    .onUploadComplete(async ({ metadata }) => {
      return { uploadedBy: metadata.userId };
    }),
} satisfies FileRouter;

export type OurFileRouter = typeof ourFileRouter;