package dto

import "time"

type CreateSiteRequest struct {
	Code     string `json:"code" binding:"required,min=2,max=64"`
	Name     string `json:"name" binding:"required,min=2,max=120"`
	Location string `json:"location" binding:"omitempty,max=255"`
}

type UpdateSiteRequest struct {
	Name     *string `json:"name" binding:"omitempty,min=2,max=120"`
	Location *string `json:"location" binding:"omitempty,max=255"`
}

type SiteResponse struct {
	ID        string    `json:"id"`
	Code      string    `json:"code"`
	Name      string    `json:"name"`
	Location  string    `json:"location"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}
