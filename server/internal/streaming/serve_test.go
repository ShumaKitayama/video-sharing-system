package streaming

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"video-sharing-system/server/internal/storage"
)

func TestServeFileRedirectsThroughBlobCacheProxy(t *testing.T) {
	t.Run("no proxy configured redirects directly to blob URL", func(t *testing.T) {
		store := storage.NewVideoStorage(t.TempDir(), "")
		blobURL := "https://rgzpk0tsgq3mqf8f.public.blob.vercel-storage.com/sample-123.mp4"

		req := httptest.NewRequest(http.MethodGet, "/api/v1/videos/1/stream", nil)
		rec := httptest.NewRecorder()

		if err := ServeFile(rec, req, store, blobURL, time.Now()); err != nil {
			t.Fatalf("ServeFile error: %v", err)
		}
		if rec.Code != http.StatusTemporaryRedirect {
			t.Fatalf("status = %d, want %d", rec.Code, http.StatusTemporaryRedirect)
		}
		if got := rec.Header().Get("Location"); got != blobURL {
			t.Fatalf("Location = %q, want %q", got, blobURL)
		}
	})

	t.Run("proxy configured rewrites vercel blob URL", func(t *testing.T) {
		store := storage.NewVideoStorage(t.TempDir(), "")
		store.SetBlobCacheProxyURL("https://video-blob-cache.shin-deployment.workers.dev/")
		blobURL := "https://rgzpk0tsgq3mqf8f.public.blob.vercel-storage.com/folder/sample%201.mp4"

		req := httptest.NewRequest(http.MethodGet, "/api/v1/videos/1/stream", nil)
		rec := httptest.NewRecorder()

		if err := ServeFile(rec, req, store, blobURL, time.Now()); err != nil {
			t.Fatalf("ServeFile error: %v", err)
		}
		if rec.Code != http.StatusTemporaryRedirect {
			t.Fatalf("status = %d, want %d", rec.Code, http.StatusTemporaryRedirect)
		}
		want := "https://video-blob-cache.shin-deployment.workers.dev/v/rgzpk0tsgq3mqf8f.public.blob.vercel-storage.com/folder/sample%201.mp4"
		if got := rec.Header().Get("Location"); got != want {
			t.Fatalf("Location = %q, want %q", got, want)
		}
		if got := rec.Header().Get("Cache-Control"); got != "private, max-age=300" {
			t.Fatalf("Cache-Control = %q, want %q", got, "private, max-age=300")
		}
	})

	t.Run("proxy configured does not rewrite non-blob URL", func(t *testing.T) {
		store := storage.NewVideoStorage(t.TempDir(), "")
		store.SetBlobCacheProxyURL("https://video-blob-cache.shin-deployment.workers.dev")
		otherURL := "https://cdn.example.com/videos/sample.mp4"

		req := httptest.NewRequest(http.MethodGet, "/api/v1/videos/1/stream", nil)
		rec := httptest.NewRecorder()

		if err := ServeFile(rec, req, store, otherURL, time.Now()); err != nil {
			t.Fatalf("ServeFile error: %v", err)
		}
		if rec.Code != http.StatusTemporaryRedirect {
			t.Fatalf("status = %d, want %d", rec.Code, http.StatusTemporaryRedirect)
		}
		if got := rec.Header().Get("Location"); got != otherURL {
			t.Fatalf("Location = %q, want %q", got, otherURL)
		}
	})
}
