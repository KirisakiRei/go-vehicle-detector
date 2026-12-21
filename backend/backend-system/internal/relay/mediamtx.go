package relay

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type MediaRelay interface {
	ProbeSource(ctx context.Context, sourceRTSPURL string) error
	UpsertPath(ctx context.Context, cameraCode string, sourceRTSPURL string) error
	DeletePath(ctx context.Context, cameraCode string) error
	RelayRTSPURL(cameraCode string) string
	RelayWebRTCURL(cameraCode string) string
}

type MediaMTXClient struct {
	apiBaseURL    string
	rtspBaseURL   string
	webrtcBaseURL string
	httpClient    *http.Client
}

func NewMediaMTXClient(apiBaseURL, rtspBaseURL, webrtcBaseURL string) *MediaMTXClient {
	return &MediaMTXClient{
		apiBaseURL:    strings.TrimRight(strings.TrimSpace(apiBaseURL), "/"),
		rtspBaseURL:   strings.TrimRight(strings.TrimSpace(rtspBaseURL), "/"),
		webrtcBaseURL: strings.TrimRight(strings.TrimSpace(webrtcBaseURL), "/"),
		httpClient: &http.Client{
			Timeout: 4 * time.Second,
		},
	}
}

func (c *MediaMTXClient) RelayRTSPURL(cameraCode string) string {
	return fmt.Sprintf("%s/%s", c.rtspBaseURL, url.PathEscape(cameraCode))
}

func (c *MediaMTXClient) RelayWebRTCURL(cameraCode string) string {
	return fmt.Sprintf("%s/%s/whep", c.webrtcBaseURL, url.PathEscape(cameraCode))
}

type pathConfigPayload struct {
	Source         string `json:"source"`
	RTSPTransport  string `json:"rtspTransport"`
	SourceOnDemand bool   `json:"sourceOnDemand"`
}

func (c *MediaMTXClient) ProbeSource(ctx context.Context, sourceRTSPURL string) error {
	return ProbeRTSPSource(ctx, sourceRTSPURL)
}

func (c *MediaMTXClient) UpsertPath(ctx context.Context, cameraCode string, sourceRTSPURL string) error {
	if c.apiBaseURL == "" || strings.TrimSpace(sourceRTSPURL) == "" {
		return nil
	}

	body, err := json.Marshal(pathConfigPayload{
		Source:         strings.TrimSpace(sourceRTSPURL),
		RTSPTransport:  "tcp",
		SourceOnDemand: false,
	})
	if err != nil {
		return fmt.Errorf("marshal mediamtx path config: %w", err)
	}

	escaped := url.PathEscape(cameraCode)
	addURL := fmt.Sprintf("%s/v3/config/paths/add/%s", c.apiBaseURL, escaped)
	status, msg, err := c.doJSON(ctx, http.MethodPost, addURL, body)
	if err != nil {
		return err
	}
	if status >= 200 && status < 300 {
		return nil
	}

	// Path already exists in MediaMTX (e.g. static config or previous add); patch it in place.
	if status == http.StatusBadRequest || status == http.StatusConflict {
		patchURL := fmt.Sprintf("%s/v3/config/paths/patch/%s", c.apiBaseURL, escaped)
		patchStatus, patchMsg, patchErr := c.doJSON(ctx, http.MethodPatch, patchURL, body)
		if patchErr != nil {
			return patchErr
		}
		if patchStatus >= 200 && patchStatus < 300 {
			return nil
		}
		return fmt.Errorf("mediamtx patch path failed (status %d): %s", patchStatus, patchMsg)
	}

	return fmt.Errorf("mediamtx add path failed (status %d): %s", status, msg)
}

func (c *MediaMTXClient) DeletePath(ctx context.Context, cameraCode string) error {
	if c.apiBaseURL == "" {
		return nil
	}
	deleteURL := fmt.Sprintf("%s/v3/config/paths/delete/%s", c.apiBaseURL, url.PathEscape(cameraCode))
	status, msg, err := c.doJSON(ctx, http.MethodDelete, deleteURL, nil)
	if err != nil {
		return err
	}
	if status == http.StatusNotFound || (status >= 200 && status < 300) {
		return nil
	}
	return fmt.Errorf("mediamtx delete path failed (status %d): %s", status, msg)
}

func (c *MediaMTXClient) doJSON(
	ctx context.Context,
	method string,
	endpoint string,
	payload []byte,
) (int, string, error) {
	var bodyReader io.Reader
	if payload != nil {
		bodyReader = bytes.NewReader(payload)
	}
	req, err := http.NewRequestWithContext(ctx, method, endpoint, bodyReader)
	if err != nil {
		return 0, "", fmt.Errorf("create mediamtx request: %w", err)
	}
	if payload != nil {
		req.Header.Set("Content-Type", "application/json")
	}

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return 0, "", fmt.Errorf("request mediamtx api: %w", err)
	}
	defer resp.Body.Close()

	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
	return resp.StatusCode, strings.TrimSpace(string(raw)), nil
}
