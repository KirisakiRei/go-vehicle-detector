package relay

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"net"
	"strings"
	"testing"
)

func startMockRTSPServer(t *testing.T, handler func(conn net.Conn)) string {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen mock rtsp: %v", err)
	}
	t.Cleanup(func() { _ = ln.Close() })
	go func() {
		for {
			conn, acceptErr := ln.Accept()
			if acceptErr != nil {
				return
			}
			go func(c net.Conn) {
				defer c.Close()
				handler(c)
			}(conn)
		}
	}()
	return ln.Addr().String()
}

func readRTSPHeaders(reader *bufio.Reader) (string, map[string]string, error) {
	reqLine, err := reader.ReadString('\n')
	if err != nil {
		return "", nil, err
	}
	headers := make(map[string]string)
	for {
		line, readErr := reader.ReadString('\n')
		if readErr != nil {
			return reqLine, headers, readErr
		}
		trimmed := strings.TrimSpace(line)
		if trimmed == "" {
			break
		}
		if colon := strings.IndexByte(trimmed, ':'); colon > 0 {
			headers[strings.ToLower(strings.TrimSpace(trimmed[:colon]))] = strings.TrimSpace(trimmed[colon+1:])
		}
	}
	return reqLine, headers, nil
}

func TestProbeRTSPSource_DigestAuthSuccessAndFailure(t *testing.T) {
	const (
		realm = "IP-Camera"
		nonce = "abc123nonce"
		user  = "admin"
		pass  = "TestPass@123"
	)
	addr := startMockRTSPServer(t, func(conn net.Conn) {
		reader := bufio.NewReader(conn)
		for i := 0; i < 2; i++ {
			reqLine, headers, err := readRTSPHeaders(reader)
			if err != nil {
				return
			}
			parts := strings.Fields(reqLine)
			if len(parts) < 2 {
				return
			}
			uri := parts[1]
			auth := headers["authorization"]
			if auth == "" {
				fmt.Fprintf(
					conn,
					"RTSP/1.0 401 Unauthorized\r\nCSeq: 1\r\nWWW-Authenticate: Digest realm=\"%s\", nonce=\"%s\"\r\n\r\n",
					realm,
					nonce,
				)
				continue
			}
			expected := md5Hex(md5Hex(user+":"+realm+":"+pass) + ":" + nonce + ":" + md5Hex("DESCRIBE:"+uri))
			if strings.Contains(auth, `response="`+expected+`"`) {
				if strings.HasSuffix(uri, "/missing") {
					_, _ = conn.Write([]byte("RTSP/1.0 404 Not Found\r\nCSeq: 2\r\n\r\n"))
				} else {
					_, _ = conn.Write([]byte("RTSP/1.0 200 OK\r\nCSeq: 2\r\n\r\n"))
				}
			} else {
				_, _ = conn.Write([]byte("RTSP/1.0 401 Unauthorized\r\nCSeq: 2\r\n\r\n"))
			}
		}
	})

	if err := ProbeRTSPSource(context.Background(), "rtsp://admin:TestPass%40123@"+addr+"/stream1"); err != nil {
		t.Fatalf("expected valid digest auth to succeed, got %v", err)
	}

	err := ProbeRTSPSource(context.Background(), "rtsp://admin:WrongPass@"+addr+"/stream1")
	if !errors.Is(err, ErrRTSPUnauthorized) {
		t.Fatalf("expected ErrRTSPUnauthorized for wrong password, got %v", err)
	}

	err = ProbeRTSPSource(context.Background(), "rtsp://admin:TestPass%40123@"+addr+"/missing")
	if !errors.Is(err, ErrRTSPNotFound) {
		t.Fatalf("expected ErrRTSPNotFound for invalid path, got %v", err)
	}
}
