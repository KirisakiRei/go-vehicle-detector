package relay

import (
	"bufio"
	"context"
	"crypto/md5"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"net"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

var (
	// ErrRTSPUnauthorized signals that the camera explicitly rejected the supplied credentials.
	ErrRTSPUnauthorized = errors.New("invalid camera username or password (RTSP 401 Unauthorized)")
	// ErrRTSPNotFound signals that the camera accepted auth but the requested stream path does not exist.
	ErrRTSPNotFound = errors.New("camera stream path not found (RTSP 404 Not Found)")
)

var (
	digestRealmRe = regexp.MustCompile(`(?i)realm="([^"]*)"`)
	digestNonceRe = regexp.MustCompile(`(?i)nonce="([^"]*)"`)
	digestQopRe   = regexp.MustCompile(`(?i)qop="([^"]*)"`)
)

const rtspProbeTimeout = 3 * time.Second

// ProbeRTSPSource sends at most one unauthenticated DESCRIBE + one authenticated DESCRIBE
// so invalid credentials or stream paths are caught before MediaMTX begins periodic retries
// (preventing IP camera brute-force account lockouts). Unreachable cameras do not fail the probe
// so offline pre-provisioning remains possible.
func ProbeRTSPSource(ctx context.Context, rawURL string) error {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" {
		return nil
	}
	parsed, err := url.Parse(trimmed)
	if err != nil {
		return nil
	}
	scheme := strings.ToLower(parsed.Scheme)
	if scheme != "rtsp" {
		return nil
	}
	host := parsed.Hostname()
	if host == "" {
		return nil
	}
	port := parsed.Port()
	if port == "" {
		port = "554"
	}

	var username, password string
	if parsed.User != nil {
		username = parsed.User.Username()
		password, _ = parsed.User.Password()
	}

	cleanURI := (&url.URL{
		Scheme:   "rtsp",
		Host:     net.JoinHostPort(host, port),
		Path:     parsed.Path,
		RawQuery: parsed.RawQuery,
	}).String()

	probeCtx, cancel := context.WithTimeout(ctx, rtspProbeTimeout)
	defer cancel()

	var dialer net.Dialer
	conn, err := dialer.DialContext(probeCtx, "tcp", net.JoinHostPort(host, port))
	if err != nil {
		// Camera unreachable right now; skip blocking save so offline pre-provisioning still works.
		return nil
	}
	defer conn.Close()

	if deadline, ok := probeCtx.Deadline(); ok {
		_ = conn.SetDeadline(deadline)
	}
	reader := bufio.NewReader(conn)

	status, challenges, err := sendRTSPDescribe(conn, reader, cleanURI, 1, "")
	if err != nil {
		return nil
	}
	if status == 401 {
		authHeader := buildRTSPAuthHeader(challenges, username, password, cleanURI)
		if authHeader == "" {
			return ErrRTSPUnauthorized
		}
		status, _, err = sendRTSPDescribe(conn, reader, cleanURI, 2, authHeader)
		if err != nil {
			return nil
		}
	}

	switch status {
	case 401, 403:
		return ErrRTSPUnauthorized
	case 404:
		return ErrRTSPNotFound
	default:
		return nil
	}
}

func sendRTSPDescribe(
	conn net.Conn,
	reader *bufio.Reader,
	uri string,
	cseq int,
	authHeader string,
) (int, []string, error) {
	var b strings.Builder
	fmt.Fprintf(&b, "DESCRIBE %s RTSP/1.0\r\n", uri)
	fmt.Fprintf(&b, "CSeq: %d\r\n", cseq)
	b.WriteString("Accept: application/sdp\r\n")
	if authHeader != "" {
		fmt.Fprintf(&b, "Authorization: %s\r\n", authHeader)
	}
	b.WriteString("\r\n")

	if _, err := conn.Write([]byte(b.String())); err != nil {
		return 0, nil, err
	}

	statusLine, err := reader.ReadString('\n')
	if err != nil {
		return 0, nil, err
	}
	parts := strings.Fields(statusLine)
	if len(parts) < 2 {
		return 0, nil, fmt.Errorf("malformed rtsp status line")
	}
	statusCode, err := strconv.Atoi(parts[1])
	if err != nil {
		return 0, nil, err
	}

	var challenges []string
	contentLength := 0
	for {
		line, readErr := reader.ReadString('\n')
		if readErr != nil {
			return statusCode, challenges, nil
		}
		trimmed := strings.TrimSpace(line)
		if trimmed == "" {
			break
		}
		colon := strings.IndexByte(trimmed, ':')
		if colon <= 0 {
			continue
		}
		key := strings.ToLower(strings.TrimSpace(trimmed[:colon]))
		val := strings.TrimSpace(trimmed[colon+1:])
		switch key {
		case "www-authenticate":
			challenges = append(challenges, val)
		case "content-length":
			if n, convErr := strconv.Atoi(val); convErr == nil && n > 0 {
				contentLength = n
			}
		}
	}

	if contentLength > 0 && contentLength <= 65536 {
		_, _ = reader.Discard(contentLength)
	}
	return statusCode, challenges, nil
}

func buildRTSPAuthHeader(challenges []string, username, password, uri string) string {
	if username == "" && password == "" {
		return ""
	}
	for _, ch := range challenges {
		if !strings.HasPrefix(strings.ToLower(ch), "digest") {
			continue
		}
		realmMatch := digestRealmRe.FindStringSubmatch(ch)
		nonceMatch := digestNonceRe.FindStringSubmatch(ch)
		if len(realmMatch) < 2 || len(nonceMatch) < 2 {
			continue
		}
		realm := realmMatch[1]
		nonce := nonceMatch[1]
		ha1 := md5Hex(username + ":" + realm + ":" + password)
		ha2 := md5Hex("DESCRIBE:" + uri)

		if qopMatch := digestQopRe.FindStringSubmatch(ch); len(qopMatch) >= 2 && containsAuthQop(qopMatch[1]) {
			const (
				nc     = "00000001"
				cnonce = "godetectorprobe"
			)
			resp := md5Hex(ha1 + ":" + nonce + ":" + nc + ":" + cnonce + ":auth:" + ha2)
			return fmt.Sprintf(
				`Digest username="%s", realm="%s", nonce="%s", uri="%s", qop=auth, nc=%s, cnonce="%s", response="%s"`,
				username, realm, nonce, uri, nc, cnonce, resp,
			)
		}

		resp := md5Hex(ha1 + ":" + nonce + ":" + ha2)
		return fmt.Sprintf(
			`Digest username="%s", realm="%s", nonce="%s", uri="%s", response="%s"`,
			username, realm, nonce, uri, resp,
		)
	}
	for _, ch := range challenges {
		if strings.HasPrefix(strings.ToLower(ch), "basic") {
			encoded := base64.StdEncoding.EncodeToString([]byte(username + ":" + password))
			return "Basic " + encoded
		}
	}
	return ""
}

func containsAuthQop(rawQop string) bool {
	for _, part := range strings.Split(rawQop, ",") {
		if strings.EqualFold(strings.TrimSpace(part), "auth") {
			return true
		}
	}
	return false
}

func md5Hex(input string) string {
	sum := md5.Sum([]byte(input))
	return hex.EncodeToString(sum[:])
}
