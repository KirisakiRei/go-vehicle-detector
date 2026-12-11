package relay

import (
	"context"
	"encoding/xml"
	"fmt"
	"net"
	"net/url"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
)

const onvifMulticastAddr = "239.255.255.250:3702"

type DiscoveredCamera struct {
	IP                string `json:"ip"`
	Name              string `json:"name"`
	Hardware          string `json:"hardware"`
	XAddr             string `json:"xaddr"`
	SuggestedRTSPPath string `json:"suggested_rtsp_path"`
}

// DiscoverONVIFCameras broadcasts a standard WS-Discovery probe on the local subnet and
// collects ONVIF NetworkVideoTransmitter responses within the timeout window.
func DiscoverONVIFCameras(ctx context.Context, timeout time.Duration) ([]DiscoveredCamera, error) {
	if timeout <= 0 {
		timeout = 2 * time.Second
	}

	conn, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.IPv4zero, Port: 0})
	if err != nil {
		return nil, fmt.Errorf("open udp discovery socket: %w", err)
	}
	defer conn.Close()

	dst, err := net.ResolveUDPAddr("udp4", onvifMulticastAddr)
	if err != nil {
		return nil, fmt.Errorf("resolve multicast addr: %w", err)
	}

	probe := buildONVIFProbe(uuid.NewString())
	if _, err := conn.WriteToUDP([]byte(probe), dst); err != nil {
		return nil, fmt.Errorf("send onvif discovery probe: %w", err)
	}

	deadline := time.Now().Add(timeout)
	if ctxDeadline, ok := ctx.Deadline(); ok && ctxDeadline.Before(deadline) {
		deadline = ctxDeadline
	}
	_ = conn.SetReadDeadline(deadline)

	byIP := make(map[string]DiscoveredCamera)
	buf := make([]byte, 8192)

	for {
		if ctx.Err() != nil {
			break
		}
		n, remoteAddr, readErr := conn.ReadFromUDP(buf)
		if readErr != nil {
			if netErr, ok := readErr.(net.Error); ok && netErr.Timeout() {
				break
			}
			break
		}

		fallbackIP := ""
		if remoteAddr != nil && remoteAddr.IP != nil {
			fallbackIP = remoteAddr.IP.String()
		}
		for _, cam := range parseONVIFProbeMatches(buf[:n], fallbackIP) {
			if cam.IP == "" {
				continue
			}
			if _, exists := byIP[cam.IP]; !exists {
				byIP[cam.IP] = cam
			}
		}
	}

	out := make([]DiscoveredCamera, 0, len(byIP))
	for _, cam := range byIP {
		out = append(out, cam)
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].IP < out[j].IP
	})
	return out, nil
}

func buildONVIFProbe(messageID string) string {
	return fmt.Sprintf(`<?xml version="1.0" encoding="UTF-8"?>
<e:Envelope xmlns:e="http://www.w3.org/2003/05/soap-envelope"
  xmlns:w="http://schemas.xmlsoap.org/ws/2004/08/addressing"
  xmlns:d="http://schemas.xmlsoap.org/ws/2005/04/discovery"
  xmlns:dn="http://www.onvif.org/ver10/network/wsdl">
  <e:Header>
    <w:MessageID>uuid:%s</w:MessageID>
    <w:To e:mustUnderstand="true">urn:schemas-xmlsoap-org:ws:2005:04:discovery</w:To>
    <w:Action a:mustUnderstand="true" xmlns:a="http://schemas.xmlsoap.org/ws/2004/08/addressing">http://schemas.xmlsoap.org/ws/2005/04/discovery/Probe</w:Action>
  </e:Header>
  <e:Body>
    <d:Probe>
      <d:Types>dn:NetworkVideoTransmitter</d:Types>
    </d:Probe>
  </e:Body>
</e:Envelope>`, messageID)
}

type probeEnvelope struct {
	Body struct {
		ProbeMatches struct {
			Matches []struct {
				Scopes string `xml:"Scopes"`
				XAddrs string `xml:"XAddrs"`
			} `xml:"ProbeMatch"`
		} `xml:"ProbeMatches"`
	} `xml:"Body"`
}

func parseONVIFProbeMatches(raw []byte, fallbackIP string) []DiscoveredCamera {
	var env probeEnvelope
	if err := xml.Unmarshal(raw, &env); err != nil {
		return nil
	}

	out := make([]DiscoveredCamera, 0, len(env.Body.ProbeMatches.Matches))
	for _, match := range env.Body.ProbeMatches.Matches {
		xaddr := firstNonEmptyToken(match.XAddrs)
		ip := extractHostIP(xaddr)
		if ip == "" {
			ip = fallbackIP
		}
		if ip == "" {
			continue
		}

		name, hardware := extractScopeLabels(match.Scopes)
		if name == "" && hardware != "" {
			name = hardware
		}
		if name == "" {
			name = "IP Camera " + ip
		}

		out = append(out, DiscoveredCamera{
			IP:                ip,
			Name:              name,
			Hardware:          hardware,
			XAddr:             xaddr,
			SuggestedRTSPPath: suggestRTSPPath(name + " " + hardware + " " + match.Scopes),
		})
	}
	return out
}

func firstNonEmptyToken(raw string) string {
	for _, token := range strings.Fields(raw) {
		if strings.HasPrefix(token, "http://") || strings.HasPrefix(token, "https://") {
			return token
		}
	}
	fields := strings.Fields(raw)
	if len(fields) > 0 {
		return fields[0]
	}
	return ""
}

func extractHostIP(rawURL string) string {
	if rawURL == "" {
		return ""
	}
	parsed, err := url.Parse(rawURL)
	if err != nil {
		return ""
	}
	host := parsed.Hostname()
	if net.ParseIP(host) != nil {
		return host
	}
	return ""
}

func extractScopeLabels(scopes string) (string, string) {
	var name, hardware string
	for _, token := range strings.Fields(scopes) {
		lower := strings.ToLower(token)
		if idx := strings.Index(lower, "onvif://www.onvif.org/name/"); idx >= 0 {
			val := token[idx+len("onvif://www.onvif.org/name/"):]
			if decoded, err := url.QueryUnescape(val); err == nil && decoded != "" {
				name = strings.ReplaceAll(decoded, "_", " ")
			}
		} else if idx := strings.Index(lower, "onvif://www.onvif.org/hardware/"); idx >= 0 {
			val := token[idx+len("onvif://www.onvif.org/hardware/"):]
			if decoded, err := url.QueryUnescape(val); err == nil && decoded != "" {
				hardware = strings.ReplaceAll(decoded, "_", " ")
			}
		}
	}
	return strings.TrimSpace(name), strings.TrimSpace(hardware)
}

func suggestRTSPPath(hints string) string {
	lower := strings.ToLower(hints)
	switch {
	case strings.Contains(lower, "hikvision"):
		return "/Streaming/Channels/101"
	case strings.Contains(lower, "dahua"):
		return "/cam/realmonitor?channel=1&subtype=0"
	case strings.Contains(lower, "axis"):
		return "/axis-media/media.amp"
	default:
		return "/stream1"
	}
}
