import { z } from 'zod';

/** What a phone's camera and a scanner make. Not HEIC: other people's browsers cannot show it, and iPhones convert it when asked for JPEG. */
export const FILE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_FILES = 5;

export const NewFileSchema = z.object({
  /** Shown to staff and used as the name of the download: without slashes and the invisible characters that turn "gpj.exe" around. */
  name: z
    .string()
    .max(200)
    .transform((s) => s.replace(/[\p{C}/\\]/gu, '').trim())
    .pipe(z.string().min(1, 'The file needs a name')),
  type: z.enum(FILE_TYPES, 'Choose a photo (JPEG, PNG or WebP) or a PDF'),
  size: z.int().min(1, 'This file is empty').max(MAX_FILE_BYTES, 'Choose a file of at most 10 MB'),
});
export type NewFile = z.infer<typeof NewFileSchema>;

export const BookingFileSchema = z.object({ id: z.uuid(), name: z.string(), type: z.enum(FILE_TYPES), size: z.int() });
export type BookingFile = z.infer<typeof BookingFileSchema>;

/** Where the browser sends the bytes itself, with exactly these headers. */
export const UploadSchema = z.object({ id: z.uuid(), url: z.url(), headers: z.record(z.string(), z.string()) });
export type Upload = z.infer<typeof UploadSchema>;
export const FileLinkSchema = z.object({ url: z.url() });
export type FileLink = z.infer<typeof FileLinkSchema>;
