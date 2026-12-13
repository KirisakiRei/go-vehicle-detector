package lab

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestResolveSafeSubpathBlocksTraversal(t *testing.T) {
	base := t.TempDir()
	safe, err := ResolveSafeSubpath(base, "gate-motor/2026/12/24/140532_ojol.jpg")
	if err != nil {
		t.Fatalf("expected valid subpath, got %v", err)
	}
	if !strings.HasPrefix(safe, base) {
		t.Fatalf("expected resolved path under %s, got %s", base, safe)
	}

	for _, evil := range []string{"../secret.txt", "a/../../secret.txt", "..\\secret.txt"} {
		if _, err := ResolveSafeSubpath(base, evil); err == nil {
			t.Fatalf("expected traversal %q to be rejected", evil)
		}
	}
}

func TestManagerListAndUploadVideos(t *testing.T) {
	root := t.TempDir()
	rawDir := filepath.Join(root, "raw")
	labDir := filepath.Join(root, "lab")
	if err := os.MkdirAll(rawDir, 0o755); err != nil {
		t.Fatalf("mkdir raw: %v", err)
	}
	if err := os.WriteFile(filepath.Join(rawDir, "gate_test.mp4"), []byte("fake-mp4-bytes"), 0o644); err != nil {
		t.Fatalf("write raw video: %v", err)
	}

	mgr := NewManager(labDir, rawDir, root, "", nil)
	uploaded, err := mgr.SaveUploadedVideo("My Gate Clip.mp4", strings.NewReader("uploaded-bytes"))
	if err != nil {
		t.Fatalf("SaveUploadedVideo failed: %v", err)
	}
	if uploaded.Source != "uploaded" || !strings.HasSuffix(uploaded.Name, ".mp4") {
		t.Fatalf("unexpected uploaded asset: %+v", uploaded)
	}

	videos, err := mgr.ListVideos()
	if err != nil {
		t.Fatalf("ListVideos failed: %v", err)
	}
	if len(videos) != 2 {
		t.Fatalf("expected 2 videos (raw + uploaded), got %d", len(videos))
	}

	if err := mgr.DeleteUploadedVideo(uploaded.Name); err != nil {
		t.Fatalf("DeleteUploadedVideo failed: %v", err)
	}
	videosAfter, err := mgr.ListVideos()
	if err != nil {
		t.Fatalf("ListVideos after delete failed: %v", err)
	}
	if len(videosAfter) != 1 {
		t.Fatalf("expected 1 remaining video, got %d", len(videosAfter))
	}
}
