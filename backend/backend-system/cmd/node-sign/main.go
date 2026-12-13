package main

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/hex"
	"flag"
	"fmt"
	"os"

	"go-detector/backend-system/internal/attestation"
)

func main() {
	if len(os.Args) < 2 {
		fmt.Fprintln(os.Stderr, "usage: node-sign <keygen|fingerprint|sign>")
		os.Exit(2)
	}

	switch os.Args[1] {
	case "keygen":
		pub, priv, err := ed25519.GenerateKey(rand.Reader)
		if err != nil {
			fmt.Fprintf(os.Stderr, "keygen failed: %v\n", err)
			os.Exit(1)
		}
		fmt.Printf("NODE_VERIFY_PUBKEY=%s\n", hex.EncodeToString(pub))
		fmt.Printf("NODE_SIGN_PRIVKEY=%s\n", hex.EncodeToString(priv))
	case "fingerprint":
		fs := flag.NewFlagSet("fingerprint", flag.ExitOnError)
		hwID := fs.String("hw-id", "", "optional explicit hardware ID override")
		_ = fs.Parse(os.Args[2:])
		fmt.Println(attestation.ComputeFingerprint(*hwID))
	case "sign":
		fs := flag.NewFlagSet("sign", flag.ExitOnError)
		privHex := fs.String("priv", "", "ed25519 private key hex")
		nodeID := fs.String("node", "", "target server fingerprint")
		expires := fs.String("expires", "", "optional RFC3339 UTC expiration timestamp")
		_ = fs.Parse(os.Args[2:])

		token, err := attestation.Sign(*privHex, attestation.Payload{
			NodeID:    *nodeID,
			ExpiresAt: *expires,
		})
		if err != nil {
			fmt.Fprintf(os.Stderr, "sign failed: %v\n", err)
			os.Exit(1)
		}
		fmt.Println(token)
	default:
		fmt.Fprintf(os.Stderr, "unknown subcommand %q (expected keygen|fingerprint|sign)\n", os.Args[1])
		os.Exit(2)
	}
}
