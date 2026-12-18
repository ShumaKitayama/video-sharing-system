package ratelimit

import (
	"sync"
	"time"
)

const maxLimiterKeys = 4096

// WindowLimiter counts events per key within a sliding-ish fixed window (pruned per Allow call).
type WindowLimiter struct {
	mu     sync.Mutex
	hits   map[string][]time.Time
	window time.Duration
	max    int
}

func New(window time.Duration, max int) *WindowLimiter {
	return &WindowLimiter{
		hits:   map[string][]time.Time{},
		window: window,
		max:    max,
	}
}

func (l *WindowLimiter) pruneLocked(cutoff time.Time) {
	if len(l.hits) <= maxLimiterKeys {
		return
	}
	for k, ts := range l.hits {
		hasRecent := false
		for _, t := range ts {
			if t.After(cutoff) {
				hasRecent = true
				break
			}
		}
		if !hasRecent {
			delete(l.hits, k)
		}
	}
	for len(l.hits) > maxLimiterKeys {
		for k := range l.hits {
			delete(l.hits, k)
			break
		}
	}
}

// Allow reports whether key is still under the limit; when true, records this hit.
func (l *WindowLimiter) Allow(key string) bool {
	now := time.Now()
	cutoff := now.Add(-l.window)

	l.mu.Lock()
	defer l.mu.Unlock()

	ts := l.hits[key]
	keep := ts[:0]
	for _, t := range ts {
		if t.After(cutoff) {
			keep = append(keep, t)
		}
	}
	if len(keep) == 0 {
		delete(l.hits, key)
	}
	if len(keep) >= l.max {
		l.hits[key] = keep
		return false
	}
	keep = append(keep, now)
	l.hits[key] = keep
	l.pruneLocked(cutoff)
	return true
}
