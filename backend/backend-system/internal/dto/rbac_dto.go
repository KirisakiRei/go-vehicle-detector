package dto

import "time"

type RoleResponse struct {
	ID          string    `json:"id"`
	Code        string    `json:"code"`
	Name        string    `json:"name"`
	Description string    `json:"description"`
	IsSystem    bool      `json:"is_system"`
	Permissions []string  `json:"permissions"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

type CreateRoleRequest struct {
	Code        string   `json:"code" binding:"required,min=2,max=64"`
	Name        string   `json:"name" binding:"required,min=2,max=120"`
	Description string   `json:"description" binding:"max=500"`
	Permissions []string `json:"permissions" binding:"required"`
}

type UpdateRoleRequest struct {
	Name        string   `json:"name" binding:"required,min=2,max=120"`
	Description string   `json:"description" binding:"max=500"`
	Permissions []string `json:"permissions" binding:"required"`
}

type UserResponse struct {
	ID               string     `json:"id"`
	Username         string     `json:"username"`
	FullName         string     `json:"full_name"`
	RoleID           string     `json:"role_id"`
	RoleCode         string     `json:"role_code"`
	RoleName         string     `json:"role_name"`
	Permissions      []string   `json:"permissions"`
	AllowedSiteIDs   []string   `json:"allowed_site_ids"`
	AllowedGateTypes []string   `json:"allowed_gate_types"`
	IsActive         bool       `json:"is_active"`
	LastLoginAt      *time.Time `json:"last_login_at"`
	CreatedAt        time.Time  `json:"created_at"`
	UpdatedAt        time.Time  `json:"updated_at"`
}

type CreateUserRequest struct {
	Username         string   `json:"username" binding:"required,min=3,max=64"`
	FullName         string   `json:"full_name" binding:"required,min=2,max=120"`
	Password         string   `json:"password" binding:"required,min=8,max=128"`
	RoleID           string   `json:"role_id" binding:"required"`
	AllowedSiteIDs   []string `json:"allowed_site_ids"`
	AllowedGateTypes []string `json:"allowed_gate_types"`
	IsActive         *bool    `json:"is_active"`
}

type UpdateUserRequest struct {
	FullName         string   `json:"full_name" binding:"required,min=2,max=120"`
	RoleID           string   `json:"role_id" binding:"required"`
	AllowedSiteIDs   []string `json:"allowed_site_ids"`
	AllowedGateTypes []string `json:"allowed_gate_types"`
	IsActive         bool     `json:"is_active"`
}

type ResetUserPasswordRequest struct {
	NewPassword string `json:"new_password" binding:"required,min=8,max=128"`
}

type ChangeOwnPasswordRequest struct {
	CurrentPassword string `json:"current_password" binding:"required,min=1,max=128"`
	NewPassword     string `json:"new_password" binding:"required,min=8,max=128"`
}
