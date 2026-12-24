-- Videos for the public website, stored next to the pictures so they survive redeploys.
-- Pictures keep their 5 MB limit; videos may be up to 30 MB (VIDEO_MAX_BYTES in shared/website.ts).
ALTER TABLE website_media DROP CONSTRAINT website_media_mime_check;
ALTER TABLE website_media DROP CONSTRAINT website_media_bytes_check;
ALTER TABLE website_media ADD CONSTRAINT website_media_mime_check
  CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'));
ALTER TABLE website_media ADD CONSTRAINT website_media_bytes_check
  CHECK (bytes > 0 AND bytes <= CASE WHEN mime LIKE 'video/%' THEN 31457280 ELSE 5242880 END);
-- Already-compressed media: store uncompressed so a byte range is read without loading the whole file.
ALTER TABLE website_media ALTER COLUMN data SET STORAGE EXTERNAL;
