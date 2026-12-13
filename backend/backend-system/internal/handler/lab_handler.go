package handler

import (
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/gin-gonic/gin"

	"go-detector/backend-system/internal/lab"
	"go-detector/backend-system/pkg/httpx"
)

type LabHandler struct {
	manager      *lab.Manager
	snapshotsDir string
}

func NewLabHandler(manager *lab.Manager, snapshotsDir string) *LabHandler {
	absSnap, _ := filepath.Abs(snapshotsDir)
	return &LabHandler{
		manager:      manager,
		snapshotsDir: absSnap,
	}
}

func (h *LabHandler) ListVideos(c *gin.Context) {
	videos, err := h.manager.ListVideos()
	if err != nil {
		httpx.HandleError(c, err)
		return
	}
	httpx.OK(c, "lab videos retrieved", videos)
}

func (h *LabHandler) UploadVideo(c *gin.Context) {
	reader, err := c.Request.MultipartReader()
	if err != nil {
		httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "multipart form upload required", err.Error())
		return
	}
	for {
		part, nextErr := reader.NextPart()
		if nextErr == io.EOF {
			break
		}
		if nextErr != nil {
			httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "failed to read upload stream", nextErr.Error())
			return
		}
		if part.FormName() != "file" || strings.TrimSpace(part.FileName()) == "" {
			_ = part.Close()
			continue
		}
		asset, saveErr := h.manager.SaveUploadedVideo(part.FileName(), part)
		_ = part.Close()
		if saveErr != nil {
			httpx.HandleError(c, saveErr)
			return
		}
		httpx.Created(c, "video uploaded", asset)
		return
	}
	httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "missing video file field", nil)
}

func (h *LabHandler) StreamVideo(c *gin.Context) {
	resolved, err := h.manager.ResolveVideoPath(c.Param("source"), c.Param("name"))
	if err != nil {
		httpx.HandleError(c, err)
		return
	}
	serveFileWithRange(c, resolved)
}

func (h *LabHandler) DeleteUploadedVideo(c *gin.Context) {
	if err := h.manager.DeleteUploadedVideo(c.Param("name")); err != nil {
		httpx.HandleError(c, err)
		return
	}
	httpx.OK(c, "uploaded video deleted", gin.H{"deleted": true})
}

func (h *LabHandler) StartRun(c *gin.Context) {
	var req lab.StartRunRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		httpx.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid lab run payload", err.Error())
		return
	}
	rec, err := h.manager.StartRun(req)
	if err != nil {
		httpx.HandleError(c, err)
		return
	}
	httpx.Created(c, "lab analysis started", rec)
}

func (h *LabHandler) ListRuns(c *gin.Context) {
	runs, err := h.manager.ListRuns()
	if err != nil {
		httpx.HandleError(c, err)
		return
	}
	httpx.OK(c, "lab runs retrieved", runs)
}

func (h *LabHandler) GetRun(c *gin.Context) {
	rec, err := h.manager.GetRun(c.Param("id"))
	if err != nil {
		httpx.HandleError(c, err)
		return
	}
	httpx.OK(c, "lab run retrieved", rec)
}

func (h *LabHandler) CancelRun(c *gin.Context) {
	rec, err := h.manager.CancelRun(c.Param("id"))
	if err != nil {
		httpx.HandleError(c, err)
		return
	}
	httpx.OK(c, "lab run cancellation requested", rec)
}

func (h *LabHandler) DeleteRun(c *gin.Context) {
	if err := h.manager.DeleteRun(c.Param("id")); err != nil {
		httpx.HandleError(c, err)
		return
	}
	httpx.OK(c, "lab run deleted", gin.H{"deleted": true})
}

func (h *LabHandler) ServeRunFile(c *gin.Context) {
	resolved, err := h.manager.ResolveRunFile(c.Param("id"), c.Param("filepath"))
	if err != nil {
		httpx.HandleError(c, err)
		return
	}
	serveFileWithRange(c, resolved)
}

func (h *LabHandler) ServeProductionSnapshot(c *gin.Context) {
	resolved, err := lab.ResolveSafeSubpath(h.snapshotsDir, c.Param("filepath"))
	if err != nil {
		httpx.HandleError(c, err)
		return
	}
	info, statErr := os.Stat(resolved)
	if statErr != nil || info.IsDir() {
		httpx.Error(c, http.StatusNotFound, "NOT_FOUND", "snapshot not found", nil)
		return
	}
	serveFileWithRange(c, resolved)
}

func serveFileWithRange(c *gin.Context, absPath string) {
	file, err := os.Open(absPath)
	if err != nil {
		httpx.Error(c, http.StatusNotFound, "NOT_FOUND", "file not found", nil)
		return
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		httpx.Error(c, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to stat file", nil)
		return
	}
	http.ServeContent(c.Writer, c.Request, info.Name(), info.ModTime(), file)
}
