package storage

import (
	"net/url"
	"strings"
	"testing"
	"time"
)

func TestR2ClientPresignAndManagedURL(t *testing.T) {
	if c := NewR2Client(R2Config{}); c != nil {
		t.Fatalf("expected nil client for empty config")
	}

	c := NewR2Client(R2Config{
		AccountID:       "acct123",
		AccessKeyID:     "key123",
		SecretAccessKey: "secret123",
		Bucket:          "my-bucket",
		PublicBaseURL:   "https://pub-abc.r2.dev/",
	})
	if c == nil {
		t.Fatalf("expected non-nil R2Client")
	}

	if !c.IsManagedURL("https://pub-abc.r2.dev/videos/abc.mp4") {
		t.Fatalf("expected IsManagedURL to match public base")
	}
	if c.IsManagedURL("https://other.r2.dev/videos/abc.mp4") {
		t.Fatalf("expected IsManagedURL to reject different host")
	}

	uploadURL, publicURL, err := c.PresignPut("videos/test-1.mp4", "video/mp4", 15*time.Minute)
	if err != nil {
		t.Fatalf("PresignPut failed: %v", err)
	}
	if publicURL != "https://pub-abc.r2.dev/videos/test-1.mp4" {
		t.Fatalf("unexpected publicURL: %s", publicURL)
	}
	u, err := url.Parse(uploadURL)
	if err != nil {
		t.Fatalf("parse uploadURL: %v", err)
	}
	if u.Host != "acct123.r2.cloudflarestorage.com" || u.Path != "/my-bucket/videos/test-1.mp4" {
		t.Fatalf("unexpected uploadURL host/path: %s", uploadURL)
	}
	q := u.Query()
	if q.Get("X-Amz-Algorithm") != "AWS4-HMAC-SHA256" || q.Get("X-Amz-Signature") == "" {
		t.Fatalf("missing SigV4 query parameters: %s", uploadURL)
	}
	if !strings.Contains(q.Get("X-Amz-SignedHeaders"), "content-type") {
		t.Fatalf("expected content-type in signed headers: %s", uploadURL)
	}
}
