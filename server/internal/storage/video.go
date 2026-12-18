package storage

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/google/uuid"

	"video-sharing-system/server/internal/validation"
)

const copyBufferSize = 32 * 1024

// Sentinel storage errors mapped cleanly by the service layer.
var (
	ErrPayloadTooLarge  = errors.New("payload too large")
	ErrUnsupportedMedia = errors.New("unsupported media type")
	ErrEmptyFile        = errors.New("empty file")
)

// MaxVideoBytes is the largest video a student can upload (30MB).
// It is kept small on purpose: the Vercel Blob free plan allows 1GB of
// storage and 10GB of downloads per month for the whole class.
const MaxVideoBytes = 30 * 1024 * 1024

// MaxThumbnailBytes is the largest thumbnail image accepted (1MB).
const MaxThumbnailBytes = 1 * 1024 * 1024

type VideoStorage struct {
	root              string
	blobToken         string
	blobCacheProxyURL string
	r2                *R2Client
}

func NewVideoStorage(root string, blobToken string) *VideoStorage {
	return &VideoStorage{root: root, blobToken: blobToken}
}

// SetR2Client attaches an optional Cloudflare R2 client for direct uploads/deletes.
func (s *VideoStorage) SetR2Client(c *R2Client) {
	s.r2 = c
}

// R2Enabled reports whether Cloudflare R2 direct storage is configured.
func (s *VideoStorage) R2Enabled() bool {
	return s.r2 != nil
}

// IsManagedR2URL reports whether rawURL points to our configured R2 public base URL.
func (s *VideoStorage) IsManagedR2URL(rawURL string) bool {
	return s.r2 != nil && s.r2.IsManagedURL(rawURL)
}

// PresignR2Upload issues a short-lived SigV4 PUT URL and its public URL.
func (s *VideoStorage) PresignR2Upload(key, contentType string, validFor time.Duration) (uploadURL, publicURL string, err error) {
	if s.r2 == nil {
		return "", "", fmt.Errorf("r2 storage is not configured")
	}
	return s.r2.PresignPut(key, contentType, validFor)
}

// SetBlobCacheProxyURL configures an optional cache proxy base URL for Vercel Blob redirects.
func (s *VideoStorage) SetBlobCacheProxyURL(baseURL string) {
	s.blobCacheProxyURL = strings.TrimRight(strings.TrimSpace(baseURL), "/")
}

// BlobCacheProxyURL returns the configured cache proxy base URL, or empty if unset.
func (s *VideoStorage) BlobCacheProxyURL() string {
	return s.blobCacheProxyURL
}

func (s *VideoStorage) Root() string {
	return s.root
}

// BlobEnabled reports whether persistent Vercel Blob storage is configured.
func (s *VideoStorage) BlobEnabled() bool {
	return s.blobToken != ""
}

// IssueBlobClientToken returns a short-lived token allowing the browser to
// upload a single video object directly to Vercel Blob.
func (s *VideoStorage) IssueBlobClientToken(pathname string, allowedContentTypes []string, maxBytes int64, validFor time.Duration) (string, error) {
	return GenerateBlobClientToken(s.blobToken, pathname, allowedContentTypes, maxBytes, validFor)
}

// StatBlob reads size and content type of an uploaded blob via HEAD.
func (s *VideoStorage) StatBlob(ctx context.Context, blobURL string) (int64, string, error) {
	return statBlob(ctx, blobURL)
}

// StatRemoteVideo reads total size and magic-byte sniffed MIME of a remote video.
func (s *VideoStorage) StatRemoteVideo(ctx context.Context, rawURL string) (size int64, sniffedMIME, headerContentType string, err error) {
	return statRemoteVideo(ctx, rawURL)
}

// StatRemoteImage reads total size and magic-byte sniffed MIME of a remote thumbnail image.
func (s *VideoStorage) StatRemoteImage(ctx context.Context, rawURL string) (size int64, sniffedMIME string, err error) {
	return statRemoteImage(ctx, rawURL)
}

// AbsolutePath resolves a relative storage key under root.
func (s *VideoStorage) AbsolutePath(storageKey string) string {
	clean := filepath.Clean(storageKey)
	return filepath.Join(s.root, clean)
}

// PrepareWritableDir ensures root exists and is writable.
func (s *VideoStorage) PrepareWritableDir(ctx context.Context) error {
	if s.r2 != nil {
		return nil
	}
	if s.blobToken != "" {
		return nil
	}

	select {
	case <-ctx.Done():
		return ctx.Err()
	default:
	}
	if err := os.MkdirAll(s.root, 0o755); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(s.root, ".writetest-*")
	if err != nil {
		return err
	}
	path := tmp.Name()
	_ = tmp.Close()
	return os.Remove(path)
}

// SaveUploadedVideo streams src into a new UUID-named object under videos/YYYY/MM/.
func (s *VideoStorage) SaveUploadedVideo(ctx context.Context, src io.Reader, mime string, originalFilename string) (storageKey string, written int64, err error) {
	_ = originalFilename

	select {
	case <-ctx.Done():
		return "", 0, ctx.Err()
	default:
	}

	ext := validation.ExtForMIME(mime)
	if ext == "" {
		return "", 0, fmt.Errorf("unsupported mime")
	}

	now := time.Now().UTC()
	relDir := filepath.Join("videos", fmt.Sprintf("%04d", now.Year()), fmt.Sprintf("%02d", int(now.Month())))
	dir := filepath.Join(s.root, relDir)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", 0, err
	}

	id := uuid.NewString()
	fileName := id + ext
	fullPath := filepath.Join(dir, fileName)
	tmpPath := fullPath + ".part"

	f, err := os.OpenFile(tmpPath, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o644)
	if err != nil {
		return "", 0, err
	}

	buf := make([]byte, copyBufferSize)
	wrapped := readerWithContext(ctx, src)
	written, err = io.CopyBuffer(f, wrapped, buf)
	cerr := f.Close()
	if err != nil {
		_ = os.Remove(tmpPath)
		return "", 0, err
	}
	if cerr != nil {
		_ = os.Remove(tmpPath)
		return "", 0, cerr
	}
	if written > MaxVideoBytes {
		_ = os.Remove(tmpPath)
		return "", 0, ErrPayloadTooLarge
	}
	if written <= 0 {
		_ = os.Remove(tmpPath)
		return "", 0, ErrEmptyFile
	}

	headerSize := 512
	if written < int64(headerSize) {
		headerSize = int(written)
	}
	header := make([]byte, headerSize)
	select {
	case <-ctx.Done():
		_ = os.Remove(tmpPath)
		return "", 0, ctx.Err()
	default:
	}

	hf, err := os.Open(tmpPath)
	if err != nil {
		_ = os.Remove(tmpPath)
		return "", 0, err
	}
	if _, err := io.ReadFull(hf, header); err != nil {
		_ = hf.Close()
		_ = os.Remove(tmpPath)
		return "", 0, err
	}
	_ = hf.Close()

	detected := sniffVideoMIME(header)
	if detected == "" || detected != strings.TrimSpace(strings.ToLower(mime)) {
		_ = os.Remove(tmpPath)
		return "", 0, ErrUnsupportedMedia
	}

	select {
	case <-ctx.Done():
		_ = os.Remove(tmpPath)
		return "", 0, ctx.Err()
	default:
	}

	key := filepath.ToSlash(filepath.Join(relDir, fileName))

	if s.blobToken != "" {
		blobFile, err := os.Open(tmpPath)
		if err != nil {
			_ = os.Remove(tmpPath)
			return "", 0, err
		}
		// Vercel Blob REST API expects a flat pathname (e.g. uuid.mp4), not nested dirs.
		blobURL, err := uploadToBlob(ctx, s.blobToken, fileName, mime, blobFile)
		_ = blobFile.Close()
		_ = os.Remove(tmpPath)
		if err != nil {
			return "", 0, err
		}
		return blobURL, written, nil
	}

	if err := os.Rename(tmpPath, fullPath); err != nil {
		_ = os.Remove(tmpPath)
		return "", 0, err
	}

	return key, written, nil
}

// readerWithContext wraps r so reads observe ctx cancellation without buffering.
func readerWithContext(ctx context.Context, r io.Reader) io.Reader {
	if ctx == nil {
		return r
	}
	return &ctxReader{ctx: ctx, r: r}
}

type ctxReader struct {
	ctx context.Context
	r   io.Reader
}

func (cr *ctxReader) Read(p []byte) (int, error) {
	select {
	case <-cr.ctx.Done():
		return 0, cr.ctx.Err()
	default:
	}
	return cr.r.Read(p)
}

func sniffVideoMIME(header []byte) string {
	if len(header) >= 12 && string(header[4:8]) == "ftyp" {
		return "video/mp4"
	}
	if len(header) >= 4 && header[0] == 0x1A && header[1] == 0x45 && header[2] == 0xDF && header[3] == 0xA3 {
		return "video/webm"
	}
	return ""
}

func sniffImageMIME(header []byte) string {
	if len(header) >= 12 && string(header[0:4]) == "RIFF" && string(header[8:12]) == "WEBP" {
		return "image/webp"
	}
	if len(header) >= 3 && header[0] == 0xFF && header[1] == 0xD8 && header[2] == 0xFF {
		return "image/jpeg"
	}
	if len(header) >= 8 && header[0] == 0x89 && header[1] == 0x50 && header[2] == 0x4E && header[3] == 0x47 {
		return "image/png"
	}
	return ""
}

// Delete removes an object by relative storage key, R2 URL, or Vercel Blob URL.
func (s *VideoStorage) Delete(storageKey string) error {
	if s.r2 != nil && s.r2.IsManagedURL(storageKey) {
		return s.r2.Delete(context.Background(), storageKey)
	}
	if strings.HasPrefix(storageKey, "https://") {
		if s.blobToken == "" {
			return nil
		}
		return deleteFromBlob(context.Background(), s.blobToken, storageKey)
	}

	path := s.AbsolutePath(storageKey)
	rel, err := filepath.Rel(filepath.Clean(s.root), filepath.Clean(path))
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return fmt.Errorf("invalid storage key")
	}
	err = os.Remove(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
}
