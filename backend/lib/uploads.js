import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { keepValidUploads } from "./validate.js";

const EXT = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif", "image/avif": ".avif", "video/mp4": ".mp4", "video/webm": ".webm" };

/**
 * Upload middleware factory. Files get random names (no user-controlled paths), the declared type is
 * checked AND the real file content is sniffed afterwards (a renamed .exe/.html/.svg is rejected).
 * Usage: await runUpload(uploader, req, res) → { files } | throws { status, message }
 */
export function makeUploader({ dir, mimes, sniff, maxBytes, maxFiles, field = "files" }) {
  fs.mkdirSync(dir, { recursive: true });
  const m = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, dir),
      filename: (_req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${EXT[file.mimetype] || ""}`),
    }),
    limits: { fileSize: maxBytes, files: maxFiles, fields: 30, fieldSize: 20000 },
    fileFilter: (_req, file, cb) => cb(null, mimes.includes(file.mimetype)),
  }).array(field, maxFiles);
  return (req, res) => new Promise((resolve, reject) => {
    m(req, res, (err) => {
      if (err) {
        const msg = err.code === "LIMIT_FILE_SIZE" ? `Each file must be under ${Math.round(maxBytes / 1048576)} MB`
          : err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE" ? `You can upload up to ${maxFiles} files` : "Upload failed";
        return reject(Object.assign(new Error(msg), { status: 400 }));
      }
      const files = keepValidUploads(req.files || [], sniff);
      resolve({ files, rejected: (req.files || []).length - files.length });
    });
  });
}

export const publicUrl = (f, sub = "") => `/uploads/${sub ? sub + "/" : ""}${path.basename(f.filename)}`;
