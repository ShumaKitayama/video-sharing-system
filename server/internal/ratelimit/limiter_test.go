package ratelimit

import (
	"fmt"
	"testing"
	"time"
)

func TestWindowLimiterAllowAndPrune(t *testing.T) {
	l := New(50*time.Millisecond, 2)

	if !l.Allow("a") || !l.Allow("a") {
		t.Fatalf("first two requests should be allowed")
	}
	if l.Allow("a") {
		t.Fatalf("third request within window should be rejected")
	}

	time.Sleep(60 * time.Millisecond)
	if !l.Allow("a") {
		t.Fatalf("request after window expiry should be allowed")
	}

	for i := 0; i < maxLimiterKeys+100; i++ {
		l.Allow(fmt.Sprintf("k-%d", i))
	}
	if len(l.hits) > maxLimiterKeys {
		t.Fatalf("hits map grew beyond maxLimiterKeys: got %d", len(l.hits))
	}
}
