package streaming

import (
	"errors"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"video-sharing-system/server/internal/storage"
)

func rewriteBlobCacheURL(storageKey, proxyBase string) string {
	if proxyBase == "" {
		return storageKey
	}
	parsed, err := url.Parse(storageKey)
	if err != nil || parsed.Scheme != "https" || !strings.HasSuffix(strings.ToLower(parsed.Hostname()), ".blob.vercel-storage.com") {
		return storageKey
	}
	return strings.TrimRight(proxyBase, "/") + "/v/" + parsed.Hostname() + parsed.EscapedPath()
}

// ServeFile streams file with Range support without buffering entire file.
func ServeFile(w http.ResponseWriter, req *http.Request, store *storage.VideoStorage, storageKey string, modTime time.Time) error {
	if strings.HasPrefix(storageKey, "https://") {
		target := rewriteBlobCacheURL(storageKey, store.BlobCacheProxyURL())
		w.Header().Set("Cache-Control", "private, max-age=300")
		http.Redirect(w, req, target, http.StatusTemporaryRedirect)
		return nil
	}

	path := store.AbsolutePath(storageKey)
	root := filepath.Clean(store.Root())
	target := filepath.Clean(path)
	rel, err := filepath.Rel(root, target)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return errors.New("invalid storage path")
	}

	f, err := os.Open(target)
	if err != nil {
		return err
	}
	defer f.Close()

	stat, err := f.Stat()
	if err != nil {
		return err
	}

	http.ServeContent(w, req, stat.Name(), modTime.UTC(), f)
	return nil
}
