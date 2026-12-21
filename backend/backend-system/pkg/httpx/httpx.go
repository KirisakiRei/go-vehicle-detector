package httpx

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"

	"go-detector/backend-system/pkg/apperror"
)

type SuccessResponse struct {
	Success bool   `json:"success"`
	Message string `json:"message"`
	Data    any    `json:"data"`
	Meta    any    `json:"meta"`
}

type ErrorResponse struct {
	Success bool   `json:"success"`
	Message string `json:"message"`
	Error   string `json:"error"`
	Details any    `json:"details"`
}

func OK(c *gin.Context, message string, data any) {
	c.JSON(http.StatusOK, SuccessResponse{
		Success: true,
		Message: message,
		Data:    data,
		Meta:    nil,
	})
}

func OKWithMeta(c *gin.Context, message string, data any, meta any) {
	c.JSON(http.StatusOK, SuccessResponse{
		Success: true,
		Message: message,
		Data:    data,
		Meta:    meta,
	})
}

func Created(c *gin.Context, message string, data any) {
	c.JSON(http.StatusCreated, SuccessResponse{
		Success: true,
		Message: message,
		Data:    data,
		Meta:    nil,
	})
}

func Error(c *gin.Context, status int, errCode string, message string, details any) {
	c.JSON(status, ErrorResponse{
		Success: false,
		Message: message,
		Error:   errCode,
		Details: details,
	})
}

func HandleError(c *gin.Context, err error) {
	status, code := apperror.MapHTTPStatus(err)

	var appErr *apperror.AppError
	if errors.As(err, &appErr) {
		Error(c, status, code, appErr.Message, appErr.Details)
		return
	}

	if status == http.StatusInternalServerError {
		Error(c, status, code, "internal server error", nil)
		return
	}

	Error(c, status, code, err.Error(), nil)
}
