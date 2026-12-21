package attestation

import (
	"crypto/ed25519"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"runtime"
	"strings"
	"time"
)

var (
	ErrNodeMismatch = errors.New("runtime environment verification failed: node mismatch")
	ErrNodeExpired  = errors.New("runtime environment verification failed: attestation expired")
	ErrNodeInvalid  = errors.New("runtime environment verification failed: invalid attestation")
)

// Payload binds a deployment artifact to a specific host hardware fingerprint.
type Payload struct {
	NodeID    string `json:"node_id"`
	ExpiresAt string `json:"expires_at,omitempty"`
}

// ComputeFingerprint derives a deterministic SHA-256 host identifier from OS/DMI sources.
func ComputeFingerprint(overrideHardwareID string) string {
	if trimmed := strings.TrimSpace(overrideHardwareID); trimmed != "" {
		sum := sha256.Sum256([]byte("hw:" + trimmed))
		return hex.EncodeToString(sum[:])
	}

	var parts []string
	for _, path := range []string{
		"/etc/machine-id",
		"/var/lib/dbus/machine-id",
		"/sys/class/dmi/id/product_uuid",
	} {
		raw, err := os.ReadFile(path)
		if err != nil {
			continue
		}
		if val := strings.TrimSpace(string(raw)); val != "" {
			parts = append(parts, path+"="+val)
		}
	}

	if len(parts) == 0 {
		host, _ := os.Hostname()
		parts = append(parts, "host="+strings.TrimSpace(host), "os="+runtime.GOOS, "arch="+runtime.GOARCH)
	}

	sum := sha256.Sum256([]byte(strings.Join(parts, "|")))
	return hex.EncodeToString(sum[:])
}

// Sign creates an Ed25519-signed node attestation token (base64url(payload).base64url(sig)).
func Sign(privKeyHex string, payload Payload) (string, error) {
	privBytes, err := hex.DecodeString(strings.TrimSpace(privKeyHex))
	if err != nil || len(privBytes) != ed25519.PrivateKeySize {
		return "", fmt.Errorf("invalid ed25519 private key")
	}
	if strings.TrimSpace(payload.NodeID) == "" {
		return "", fmt.Errorf("node_id is required")
	}

	rawPayload, err := json.Marshal(payload)
	if err != nil {
		return "", err
	}
	sig := ed25519.Sign(ed25519.PrivateKey(privBytes), rawPayload)
	return base64.RawURLEncoding.EncodeToString(rawPayload) + "." + base64.RawURLEncoding.EncodeToString(sig), nil
}

// Verify validates the runtime node signature when pubKeyHex is configured.
// When pubKeyHex is empty, verification is skipped so local development works unmodified.
func Verify(pubKeyHex, sigToken, sigFilePath, expectedNodeID string, now time.Time) error {
	pubHex := strings.TrimSpace(pubKeyHex)
	if pubHex == "" {
		return nil
	}

	pubBytes, err := hex.DecodeString(pubHex)
	if err != nil || len(pubBytes) != ed25519.PublicKeySize {
		return ErrNodeInvalid
	}

	token := strings.TrimSpace(sigToken)
	if token == "" && strings.TrimSpace(sigFilePath) != "" {
		raw, readErr := os.ReadFile(strings.TrimSpace(sigFilePath))
		if readErr == nil {
			token = strings.TrimSpace(string(raw))
		}
	}
	if token == "" {
		return ErrNodeInvalid
	}

	parts := strings.Split(token, ".")
	if len(parts) != 2 {
		return ErrNodeInvalid
	}
	rawPayload, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return ErrNodeInvalid
	}
	sigBytes, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil || len(sigBytes) != ed25519.SignatureSize {
		return ErrNodeInvalid
	}

	if !ed25519.Verify(ed25519.PublicKey(pubBytes), rawPayload, sigBytes) {
		return ErrNodeInvalid
	}

	var payload Payload
	if err := json.Unmarshal(rawPayload, &payload); err != nil {
		return ErrNodeInvalid
	}
	if subtle.ConstantTimeCompare([]byte(payload.NodeID), []byte(expectedNodeID)) != 1 {
		return ErrNodeMismatch
	}

	if strings.TrimSpace(payload.ExpiresAt) != "" {
		exp, parseErr := time.Parse(time.RFC3339, payload.ExpiresAt)
		if parseErr != nil {
			return ErrNodeInvalid
		}
		if now.UTC().After(exp.UTC()) {
			return ErrNodeExpired
		}
	}

	return nil
}
