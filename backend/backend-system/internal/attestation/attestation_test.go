package attestation

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestVerifyNodeAttestation(t *testing.T) {
	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatalf("generate key: %v", err)
	}
	pubHex := hex.EncodeToString(pub)
	privHex := hex.EncodeToString(priv)
	nodeID := ComputeFingerprint("test-host-01")
	now := time.Date(2026, 12, 13, 10, 0, 0, 0, time.UTC)

	// Disabled in local dev when pubkey is empty.
	if err := Verify("", "", "", nodeID, now); err != nil {
		t.Fatalf("expected bypass when pubkey empty, got %v", err)
	}

	// Valid signature passes.
	token, err := Sign(privHex, Payload{
		NodeID:    nodeID,
		ExpiresAt: now.Add(24 * time.Hour).Format(time.RFC3339),
	})
	if err != nil {
		t.Fatalf("sign: %v", err)
	}
	if err := Verify(pubHex, token, "", nodeID, now); err != nil {
		t.Fatalf("expected valid token to pass, got %v", err)
	}

	// Reading signature from file works.
	sigPath := filepath.Join(t.TempDir(), "node.sig")
	if err := os.WriteFile(sigPath, []byte(token+"\n"), 0o600); err != nil {
		t.Fatalf("write sig file: %v", err)
	}
	if err := Verify(pubHex, "", sigPath, nodeID, now); err != nil {
		t.Fatalf("expected file signature to pass, got %v", err)
	}

	// Wrong host fingerprint fails with ErrNodeMismatch.
	otherNode := ComputeFingerprint("copied-to-other-server")
	if err := Verify(pubHex, token, "", otherNode, now); !errors.Is(err, ErrNodeMismatch) {
		t.Fatalf("expected ErrNodeMismatch, got %v", err)
	}

	// Expired signature fails with ErrNodeExpired.
	if err := Verify(pubHex, token, "", nodeID, now.Add(48*time.Hour)); !errors.Is(err, ErrNodeExpired) {
		t.Fatalf("expected ErrNodeExpired, got %v", err)
	}

	// Tampered signature fails with ErrNodeInvalid.
	if err := Verify(pubHex, token+"x", "", nodeID, now); !errors.Is(err, ErrNodeInvalid) {
		t.Fatalf("expected ErrNodeInvalid, got %v", err)
	}
}
