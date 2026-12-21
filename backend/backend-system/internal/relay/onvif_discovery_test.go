package relay

import "testing"

func TestParseONVIFProbeMatches(t *testing.T) {
	sample := []byte(`<?xml version="1.0" encoding="UTF-8"?>
<SOAP-ENV:Envelope xmlns:SOAP-ENV="http://www.w3.org/2003/05/soap-envelope"
  xmlns:d="http://schemas.xmlsoap.org/ws/2005/04/discovery">
  <SOAP-ENV:Body>
    <d:ProbeMatches>
      <d:ProbeMatch>
        <d:Scopes>onvif://www.onvif.org/type/video_encoder onvif://www.onvif.org/hardware/VIGI%20C440 onvif://www.onvif.org/name/TP-Link_VIGI_C440</d:Scopes>
        <d:XAddrs>http://192.168.0.60:2020/onvif/device_service</d:XAddrs>
      </d:ProbeMatch>
    </d:ProbeMatches>
  </SOAP-ENV:Body>
</SOAP-ENV:Envelope>`)

	got := parseONVIFProbeMatches(sample, "192.168.0.60")
	if len(got) != 1 {
		t.Fatalf("expected 1 camera, got %d", len(got))
	}
	if got[0].IP != "192.168.0.60" {
		t.Fatalf("unexpected ip: %s", got[0].IP)
	}
	if got[0].Name != "TP-Link VIGI C440" {
		t.Fatalf("unexpected name: %q", got[0].Name)
	}
	if got[0].Hardware != "VIGI C440" {
		t.Fatalf("unexpected hardware: %q", got[0].Hardware)
	}
	if got[0].SuggestedRTSPPath != "/stream1" {
		t.Fatalf("unexpected rtsp path: %q", got[0].SuggestedRTSPPath)
	}
}
