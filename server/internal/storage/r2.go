package storage

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"
)

// R2Config holds Cloudflare R2 S3-compatible credentials and public base URL.
type R2Config struct {
	AccountID       string
	AccessKeyID     string
	SecretAccessKey string
	Bucket          string
	PublicBaseURL   string
}

// R2Client signs presigned PUT URLs and executes object deletes against Cloudflare R2
// using AWS SigV4 with Go's standard library only.
type R2Client struct {
	cfg        R2Config
	host       string
	publicBase string
	httpClient *http.Client
}

// NewR2Client returns nil if any required R2 configuration field is missing.
func NewR2Client(cfg R2Config) *R2Client {
	cfg.AccountID = strings.TrimSpace(cfg.AccountID)
	cfg.AccessKeyID = strings.TrimSpace(cfg.AccessKeyID)
	cfg.SecretAccessKey = strings.TrimSpace(cfg.SecretAccessKey)
	cfg.Bucket = strings.TrimSpace(cfg.Bucket)
	cfg.PublicBaseURL = strings.TrimRight(strings.TrimSpace(cfg.PublicBaseURL), "/")

	if cfg.AccountID == "" || cfg.AccessKeyID == "" || cfg.SecretAccessKey == "" || cfg.Bucket == "" || cfg.PublicBaseURL == "" {
		return nil
	}

	return &R2Client{
		cfg:        cfg,
		host:       fmt.Sprintf("%s.r2.cloudflarestorage.com", cfg.AccountID),
		publicBase: cfg.PublicBaseURL,
		httpClient: &http.Client{Timeout: 15 * time.Second},
	}
}

// IsManagedURL reports whether rawURL belongs to this R2 bucket's configured public base URL.
func (c *R2Client) IsManagedURL(rawURL string) bool {
	if c == nil {
		return false
	}
	u := strings.TrimSpace(rawURL)
	return strings.HasPrefix(u, c.publicBase+"/")
}

func (c *R2Client) objectKeyFromURL(rawURL string) (string, bool) {
	if !c.IsManagedURL(rawURL) {
		return "", false
	}
	key := strings.TrimPrefix(strings.TrimSpace(rawURL), c.publicBase+"/")
	if key == "" {
		return "", false
	}
	return key, true
}

// PresignPut generates a short-lived SigV4 presigned PUT URL and its public GET URL.
func (c *R2Client) PresignPut(key, contentType string, expires time.Duration) (uploadURL, publicURL string, err error) {
	if c == nil {
		return "", "", fmt.Errorf("r2 client not configured")
	}
	key = strings.TrimLeft(strings.TrimSpace(key), "/")
	if key == "" {
		return "", "", fmt.Errorf("object key is required")
	}
	expSec := int64(expires.Seconds())
	if expSec <= 0 {
		expSec = 900
	}

	now := time.Now().UTC()
	amzDate := now.Format("20060102T150405Z")
	dateStamp := now.Format("20060102")
	scope := dateStamp + "/auto/s3/aws4_request"
	canonicalURI := "/" + c.cfg.Bucket + "/" + escapeS3Path(key)

	signedHeaders := "host"
	canonicalHeaders := "host:" + c.host + "\n"
	if contentType != "" {
		signedHeaders = "content-type;host"
		canonicalHeaders = "content-type:" + strings.TrimSpace(contentType) + "\nhost:" + c.host + "\n"
	}

	params := url.Values{}
	params.Set("X-Amz-Algorithm", "AWS4-HMAC-SHA256")
	params.Set("X-Amz-Credential", c.cfg.AccessKeyID+"/"+scope)
	params.Set("X-Amz-Date", amzDate)
	params.Set("X-Amz-Expires", strconv.FormatInt(expSec, 10))
	params.Set("X-Amz-SignedHeaders", signedHeaders)

	canonicalQuery := encodeCanonicalQuery(params)
	canonicalRequest := strings.Join([]string{
		http.MethodPut,
		canonicalURI,
		canonicalQuery,
		canonicalHeaders,
		signedHeaders,
		"UNSIGNED-PAYLOAD",
	}, "\n")

	stringToSign := strings.Join([]string{
		"AWS4-HMAC-SHA256",
		amzDate,
		scope,
		sha256Hex([]byte(canonicalRequest)),
	}, "\n")

	sig := hex.EncodeToString(hmacSHA256(signingKey(c.cfg.SecretAccessKey, dateStamp, "auto", "s3"), stringToSign))
	uploadURL = fmt.Sprintf("https://%s%s?%s&X-Amz-Signature=%s", c.host, canonicalURI, canonicalQuery, sig)
	publicURL = c.publicBase + "/" + escapeS3Path(key)
	return uploadURL, publicURL, nil
}

// Delete removes an object by its public URL if managed by this R2 client.
func (c *R2Client) Delete(ctx context.Context, rawURL string) error {
	key, ok := c.objectKeyFromURL(rawURL)
	if !ok {
		return nil
	}

	now := time.Now().UTC()
	amzDate := now.Format("20060102T150405Z")
	dateStamp := now.Format("20060102")
	scope := dateStamp + "/auto/s3/aws4_request"
	canonicalURI := "/" + c.cfg.Bucket + "/" + escapeS3Path(key)
	payloadHash := sha256Hex(nil)

	canonicalHeaders := fmt.Sprintf("host:%s\nx-amz-content-sha256:%s\nx-amz-date:%s\n", c.host, payloadHash, amzDate)
	signedHeaders := "host;x-amz-content-sha256;x-amz-date"

	canonicalRequest := strings.Join([]string{
		http.MethodDelete,
		canonicalURI,
		"",
		canonicalHeaders,
		signedHeaders,
		payloadHash,
	}, "\n")

	stringToSign := strings.Join([]string{
		"AWS4-HMAC-SHA256",
		amzDate,
		scope,
		sha256Hex([]byte(canonicalRequest)),
	}, "\n")

	sig := hex.EncodeToString(hmacSHA256(signingKey(c.cfg.SecretAccessKey, dateStamp, "auto", "s3"), stringToSign))
	authHeader := fmt.Sprintf("AWS4-HMAC-SHA256 Credential=%s/%s, SignedHeaders=%s, Signature=%s",
		c.cfg.AccessKeyID, scope, signedHeaders, sig)

	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, "https://"+c.host+canonicalURI, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Host", c.host)
	req.Header.Set("x-amz-content-sha256", payloadHash)
	req.Header.Set("x-amz-date", amzDate)
	req.Header.Set("Authorization", authHeader)

	res, err := c.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusNoContent && res.StatusCode != http.StatusOK && res.StatusCode != http.StatusNotFound {
		body, _ := io.ReadAll(io.LimitReader(res.Body, 512))
		return fmt.Errorf("r2 delete failed: status %d: %s", res.StatusCode, strings.TrimSpace(string(body)))
	}
	return nil
}

func escapeS3Path(p string) string {
	parts := strings.Split(p, "/")
	for i, part := range parts {
		parts[i] = awsURIEscape(part)
	}
	return strings.Join(parts, "/")
}

func encodeCanonicalQuery(v url.Values) string {
	keys := make([]string, 0, len(v))
	for k := range v {
		keys = append(keys, k)
	}
	sort.Strings(keys)

	var pairs []string
	for _, k := range keys {
		ek := awsURIEscape(k)
		vals := append([]string(nil), v[k]...)
		sort.Strings(vals)
		for _, val := range vals {
			pairs = append(pairs, ek+"="+awsURIEscape(val))
		}
	}
	return strings.Join(pairs, "&")
}

func awsURIEscape(s string) string {
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		c := s[i]
		if (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '-' || c == '_' || c == '.' || c == '~' {
			b.WriteByte(c)
		} else {
			fmt.Fprintf(&b, "%%%02X", c)
		}
	}
	return b.String()
}

func sha256Hex(b []byte) string {
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:])
}

func hmacSHA256(key []byte, data string) []byte {
	mac := hmac.New(sha256.New, key)
	_, _ = mac.Write([]byte(data))
	return mac.Sum(nil)
}

func signingKey(secret, dateStamp, region, service string) []byte {
	kDate := hmacSHA256([]byte("AWS4"+secret), dateStamp)
	kRegion := hmacSHA256(kDate, region)
	kService := hmacSHA256(kRegion, service)
	return hmacSHA256(kService, "aws4_request")
}
