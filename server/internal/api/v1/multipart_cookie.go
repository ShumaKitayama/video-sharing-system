package v1

import (
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"video-sharing-system/server/internal/config"
	"video-sharing-system/server/internal/middleware"
	"video-sharing-system/server/internal/storage"
)

type tempFileReadCloser struct {
	file *os.File
	path string
}

func (t *tempFileReadCloser) Read(p []byte) (int, error) {
	return t.file.Read(p)
}

func (t *tempFileReadCloser) Close() error {
	err := t.file.Close()
	_ = os.Remove(t.path)
	return err
}

// parseVideoUpload streams multipart form parts with a bounded 32KB buffer
// directly to a temporary file on disk, avoiding 32MB in-RAM buffering.
func parseVideoUpload(c *gin.Context) (title, description, durationRaw, mime, filename string, file io.ReadCloser, err error) {
	mr, err := c.Request.MultipartReader()
	if err != nil {
		return "", "", "", "", "", nil, err
	}

	const maxFieldBytes = 8 * 1024
	var tmpPath string
	var hasFile bool

	for {
		part, perr := mr.NextPart()
		if perr == io.EOF {
			break
		}
		if perr != nil {
			if tmpPath != "" {
				_ = os.Remove(tmpPath)
			}
			return "", "", "", "", "", nil, perr
		}

		name := part.FormName()
		if name == "file" {
			if hasFile {
				_ = part.Close()
				continue
			}
			tmp, terr := os.CreateTemp("", "upload-stream-*")
			if terr != nil {
				_ = part.Close()
				return "", "", "", "", "", nil, terr
			}
			tmpPath = tmp.Name()
			buf := make([]byte, 32*1024)
			limited := io.LimitReader(part, storage.MaxVideoBytes+1)
			_, cerr := io.CopyBuffer(tmp, limited, buf)
			_ = part.Close()
			if cerr != nil {
				_ = tmp.Close()
				_ = os.Remove(tmpPath)
				return "", "", "", "", "", nil, cerr
			}
			if serr := tmp.Close(); serr != nil {
				_ = os.Remove(tmpPath)
				return "", "", "", "", "", nil, serr
			}
			mime = part.Header.Get("Content-Type")
			filename = part.FileName()
			hasFile = true
			continue
		}

		valBytes, rerr := io.ReadAll(io.LimitReader(part, maxFieldBytes))
		_ = part.Close()
		if rerr != nil {
			if tmpPath != "" {
				_ = os.Remove(tmpPath)
			}
			return "", "", "", "", "", nil, rerr
		}
		val := string(valBytes)
		switch name {
		case "title":
			title = strings.TrimSpace(val)
		case "description":
			description = val
		case "duration_seconds":
			durationRaw = strings.TrimSpace(val)
		}
	}

	if !hasFile {
		return "", "", "", "", "", nil, fmt.Errorf("missing file")
	}

	f, err := os.Open(tmpPath)
	if err != nil {
		_ = os.Remove(tmpPath)
		return "", "", "", "", "", nil, err
	}
	return title, description, durationRaw, mime, filename, &tempFileReadCloser{file: f, path: tmpPath}, nil
}

func setSessionCookie(c *gin.Context, cfg config.Config, token string) {
	ss := http.SameSiteLaxMode
	switch strings.ToLower(cfg.CookieSameSite) {
	case "strict":
		ss = http.SameSiteStrictMode
	case "none":
		ss = http.SameSiteNoneMode
	}

	c.SetSameSite(ss)
	c.SetCookie(
		middleware.SessionCookieName,
		token,
		int((24 * time.Hour).Seconds()),
		"/",
		"",
		cfg.CookieSecure,
		true,
	)
}

func clearSessionCookie(c *gin.Context, cfg config.Config) {
	ss := http.SameSiteLaxMode
	switch strings.ToLower(cfg.CookieSameSite) {
	case "strict":
		ss = http.SameSiteStrictMode
	case "none":
		ss = http.SameSiteNoneMode
	}
	c.SetSameSite(ss)
	c.SetCookie(
		middleware.SessionCookieName,
		"",
		-1,
		"/",
		"",
		cfg.CookieSecure,
		true,
	)
}
