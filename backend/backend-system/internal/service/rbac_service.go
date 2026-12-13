package service

import (
	"context"
	"errors"
	"log/slog"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"

	"go-detector/backend-system/internal/dto"
	"go-detector/backend-system/internal/middleware"
	"go-detector/backend-system/internal/model"
	"go-detector/backend-system/internal/repository"
	"go-detector/backend-system/pkg/apperror"
)

var (
	usernamePattern = regexp.MustCompile(`^[a-zA-Z0-9._-]{3,64}$`)
	roleCodePattern = regexp.MustCompile(`^[a-z0-9_-]{2,64}$`)
	validGateTypes  = map[string]struct{}{
		model.GateTypeFourWheeler: {},
		model.GateTypeMotorcycle:  {},
		model.GateTypeMixed:       {},
	}
)

type RBACService interface {
	EnsureDefaults(ctx context.Context, defaultAdminUser, defaultAdminPassword string) error
	Authenticate(ctx context.Context, username, password string) (dto.UserResponse, error)
	ResolvePrincipal(ctx context.Context, userID string) (*middleware.AuthPrincipal, error)
	GetUser(ctx context.Context, id string) (dto.UserResponse, error)
	ChangeOwnPassword(ctx context.Context, userID string, req dto.ChangeOwnPasswordRequest) error

	ListRoles(ctx context.Context) ([]dto.RoleResponse, error)
	CreateRole(ctx context.Context, req dto.CreateRoleRequest) (dto.RoleResponse, error)
	UpdateRole(ctx context.Context, id string, req dto.UpdateRoleRequest) (dto.RoleResponse, error)
	DeleteRole(ctx context.Context, id string) error

	ListUsers(ctx context.Context) ([]dto.UserResponse, error)
	CreateUser(ctx context.Context, req dto.CreateUserRequest) (dto.UserResponse, error)
	UpdateUser(ctx context.Context, id string, actorUserID string, req dto.UpdateUserRequest) (dto.UserResponse, error)
	ResetUserPassword(ctx context.Context, id string, req dto.ResetUserPasswordRequest) error
	DeleteUser(ctx context.Context, id string, actorUserID string) error
}

type rbacService struct {
	repo   repository.RBACRepository
	logger *slog.Logger
}

func NewRBACService(repo repository.RBACRepository, logger *slog.Logger) RBACService {
	return &rbacService{repo: repo, logger: logger}
}

func (s *rbacService) EnsureDefaults(
	ctx context.Context,
	defaultAdminUser, defaultAdminPassword string,
) error {
	now := time.Now().UTC()
	defaultRoles := []model.Role{
		{
			ID:          uuid.New(),
			Code:        "super_admin",
			Name:        "Super Admin",
			Description: "Full access to all modules, sites, cameras, and user access control.",
			IsSystem:    true,
			Permissions: model.StringList(slices.Clone(model.AllPermissions)),
			CreatedAt:   now,
			UpdatedAt:   now,
		},
		{
			ID:          uuid.New(),
			Code:        "operator",
			Name:        "Control Room Operator",
			Description: "Monitor live camera wall, dashboard metrics, crossing events, and exports.",
			IsSystem:    false,
			Permissions: model.StringList{
				model.PermDashboardView,
				model.PermLiveMonitorView,
				model.PermEventsView,
				model.PermEventsExport,
				model.PermCamerasView,
				model.PermSitesView,
				model.PermSystemView,
			},
			CreatedAt: now,
			UpdatedAt: now,
		},
		{
			ID:          uuid.New(),
			Code:        "viewer",
			Name:        "Management Viewer",
			Description: "Read-only access to traffic dashboard and crossing reports.",
			IsSystem:    false,
			Permissions: model.StringList{
				model.PermDashboardView,
				model.PermEventsView,
				model.PermEventsExport,
			},
			CreatedAt: now,
			UpdatedAt: now,
		},
	}

	var superAdminRole *model.Role
	for i := range defaultRoles {
		existing, err := s.repo.FindRoleByCode(ctx, defaultRoles[i].Code)
		if err == nil {
			if existing.Code == "super_admin" {
				superAdminRole = existing
			}
			continue
		}
		if !errors.Is(err, apperror.ErrNotFound) {
			return err
		}
		if createErr := s.repo.CreateRole(ctx, &defaultRoles[i]); createErr != nil {
			return createErr
		}
		if defaultRoles[i].Code == "super_admin" {
			superAdminRole = &defaultRoles[i]
		}
	}

	userCount, err := s.repo.CountUsers(ctx)
	if err != nil {
		return err
	}
	if userCount > 0 || superAdminRole == nil {
		return nil
	}

	username := strings.TrimSpace(defaultAdminUser)
	if username == "" {
		username = "admin"
	}
	password := defaultAdminPassword
	if password == "" {
		password = "ChangeMe123!"
		s.logger.Warn("ADMIN_PASSWORD not set; seeded initial super_admin with temporary password", "username", username)
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return err
	}

	adminUser := &model.User{
		ID:               uuid.New(),
		Username:         username,
		FullName:         "System Administrator",
		PasswordHash:     string(hash),
		RoleID:           superAdminRole.ID,
		AllowedSiteIDs:   model.StringList{},
		AllowedGateTypes: model.StringList{},
		IsActive:         true,
		CreatedAt:        now,
		UpdatedAt:        now,
	}
	if err := s.repo.CreateUser(ctx, adminUser); err != nil {
		return err
	}
	s.logger.Info("seeded initial super_admin user", "username", username)
	return nil
}

func (s *rbacService) Authenticate(ctx context.Context, username, password string) (dto.UserResponse, error) {
	user, err := s.repo.FindUserByUsername(ctx, strings.TrimSpace(username))
	if err != nil {
		return dto.UserResponse{}, apperror.NewValidation("invalid username or password", nil)
	}
	if !user.IsActive {
		return dto.UserResponse{}, apperror.NewValidation("account is suspended", nil)
	}
	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(password)); err != nil {
		return dto.UserResponse{}, apperror.NewValidation("invalid username or password", nil)
	}
	now := time.Now().UTC()
	_ = s.repo.UpdateLastLogin(ctx, user.ID, now)
	user.LastLoginAt = &now
	return toUserResponse(user), nil
}

func (s *rbacService) ResolvePrincipal(ctx context.Context, userID string) (*middleware.AuthPrincipal, error) {
	parsedID, err := uuid.Parse(strings.TrimSpace(userID))
	if err != nil {
		return nil, apperror.NewValidation("invalid session subject", nil)
	}
	user, err := s.repo.FindUserByID(ctx, parsedID)
	if err != nil || !user.IsActive || user.Role == nil {
		return nil, apperror.NewValidation("inactive or unknown session user", nil)
	}
	perms := make(map[string]bool, len(user.Role.Permissions))
	for _, p := range user.Role.Permissions {
		perms[p] = true
	}
	return &middleware.AuthPrincipal{
		UserID:           user.ID.String(),
		Username:         user.Username,
		FullName:         user.FullName,
		RoleCode:         user.Role.Code,
		RoleName:         user.Role.Name,
		Permissions:      perms,
		AllowedSiteIDs:   []string(user.AllowedSiteIDs),
		AllowedGateTypes: []string(user.AllowedGateTypes),
		IsSuperAdmin:     user.Role.Code == "super_admin",
	}, nil
}

func (s *rbacService) GetUser(ctx context.Context, id string) (dto.UserResponse, error) {
	uid, err := uuid.Parse(strings.TrimSpace(id))
	if err != nil {
		return dto.UserResponse{}, apperror.NewValidation("invalid user id", nil)
	}
	user, err := s.repo.FindUserByID(ctx, uid)
	if err != nil {
		return dto.UserResponse{}, err
	}
	return toUserResponse(user), nil
}

func (s *rbacService) ChangeOwnPassword(ctx context.Context, userID string, req dto.ChangeOwnPasswordRequest) error {
	uid, err := uuid.Parse(strings.TrimSpace(userID))
	if err != nil {
		return apperror.NewValidation("invalid user id", nil)
	}
	user, err := s.repo.FindUserByID(ctx, uid)
	if err != nil {
		return err
	}
	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(req.CurrentPassword)); err != nil {
		return apperror.NewValidation("current password is incorrect", nil)
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(req.NewPassword), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	user.PasswordHash = string(hash)
	user.UpdatedAt = time.Now().UTC()
	return s.repo.UpdateUser(ctx, user)
}

func (s *rbacService) ListRoles(ctx context.Context) ([]dto.RoleResponse, error) {
	roles, err := s.repo.ListRoles(ctx)
	if err != nil {
		return nil, err
	}
	res := make([]dto.RoleResponse, 0, len(roles))
	for i := range roles {
		res = append(res, toRoleResponse(&roles[i]))
	}
	return res, nil
}

func (s *rbacService) CreateRole(ctx context.Context, req dto.CreateRoleRequest) (dto.RoleResponse, error) {
	code := strings.ToLower(strings.TrimSpace(req.Code))
	if !roleCodePattern.MatchString(code) {
		return dto.RoleResponse{}, apperror.NewValidation("role code must be lowercase letters, numbers, hyphens, or underscores", nil)
	}
	perms, err := normalizePermissions(req.Permissions)
	if err != nil {
		return dto.RoleResponse{}, err
	}
	now := time.Now().UTC()
	role := &model.Role{
		ID:          uuid.New(),
		Code:        code,
		Name:        strings.TrimSpace(req.Name),
		Description: strings.TrimSpace(req.Description),
		IsSystem:    false,
		Permissions: model.StringList(perms),
		CreatedAt:   now,
		UpdatedAt:   now,
	}
	if err := s.repo.CreateRole(ctx, role); err != nil {
		return dto.RoleResponse{}, err
	}
	return toRoleResponse(role), nil
}

func (s *rbacService) UpdateRole(ctx context.Context, id string, req dto.UpdateRoleRequest) (dto.RoleResponse, error) {
	rid, err := uuid.Parse(strings.TrimSpace(id))
	if err != nil {
		return dto.RoleResponse{}, apperror.NewValidation("invalid role id", nil)
	}
	role, err := s.repo.FindRoleByID(ctx, rid)
	if err != nil {
		return dto.RoleResponse{}, err
	}
	perms, err := normalizePermissions(req.Permissions)
	if err != nil {
		return dto.RoleResponse{}, err
	}
	if role.Code == "super_admin" {
		// Prevent accidental self-lockout on system Super Admin role.
		perms = slices.Clone(model.AllPermissions)
	}
	role.Name = strings.TrimSpace(req.Name)
	role.Description = strings.TrimSpace(req.Description)
	role.Permissions = model.StringList(perms)
	role.UpdatedAt = time.Now().UTC()
	if err := s.repo.UpdateRole(ctx, role); err != nil {
		return dto.RoleResponse{}, err
	}
	return toRoleResponse(role), nil
}

func (s *rbacService) DeleteRole(ctx context.Context, id string) error {
	rid, err := uuid.Parse(strings.TrimSpace(id))
	if err != nil {
		return apperror.NewValidation("invalid role id", nil)
	}
	role, err := s.repo.FindRoleByID(ctx, rid)
	if err != nil {
		return err
	}
	if role.IsSystem {
		return apperror.NewValidation("system role cannot be deleted", nil)
	}
	assigned, err := s.repo.CountUsersByRoleID(ctx, rid)
	if err != nil {
		return err
	}
	if assigned > 0 {
		return apperror.NewValidation("reassign users before deleting this role", nil)
	}
	return s.repo.DeleteRole(ctx, rid)
}

func (s *rbacService) ListUsers(ctx context.Context) ([]dto.UserResponse, error) {
	users, err := s.repo.ListUsers(ctx)
	if err != nil {
		return nil, err
	}
	res := make([]dto.UserResponse, 0, len(users))
	for i := range users {
		res = append(res, toUserResponse(&users[i]))
	}
	return res, nil
}

func (s *rbacService) CreateUser(ctx context.Context, req dto.CreateUserRequest) (dto.UserResponse, error) {
	username := strings.TrimSpace(req.Username)
	if !usernamePattern.MatchString(username) {
		return dto.UserResponse{}, apperror.NewValidation("username must be 3-64 alphanumeric characters (._- allowed)", nil)
	}
	roleID, err := uuid.Parse(strings.TrimSpace(req.RoleID))
	if err != nil {
		return dto.UserResponse{}, apperror.NewValidation("invalid role_id", nil)
	}
	role, err := s.repo.FindRoleByID(ctx, roleID)
	if err != nil {
		return dto.UserResponse{}, err
	}
	sites := normalizeSiteCodes(req.AllowedSiteIDs)
	gates, err := normalizeGateTypes(req.AllowedGateTypes)
	if err != nil {
		return dto.UserResponse{}, err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		return dto.UserResponse{}, err
	}
	isActive := true
	if req.IsActive != nil {
		isActive = *req.IsActive
	}
	now := time.Now().UTC()
	user := &model.User{
		ID:               uuid.New(),
		Username:         username,
		FullName:         strings.TrimSpace(req.FullName),
		PasswordHash:     string(hash),
		RoleID:           role.ID,
		Role:             role,
		AllowedSiteIDs:   model.StringList(sites),
		AllowedGateTypes: model.StringList(gates),
		IsActive:         isActive,
		CreatedAt:        now,
		UpdatedAt:        now,
	}
	if err := s.repo.CreateUser(ctx, user); err != nil {
		return dto.UserResponse{}, err
	}
	return toUserResponse(user), nil
}

func (s *rbacService) UpdateUser(
	ctx context.Context,
	id string,
	actorUserID string,
	req dto.UpdateUserRequest,
) (dto.UserResponse, error) {
	uid, err := uuid.Parse(strings.TrimSpace(id))
	if err != nil {
		return dto.UserResponse{}, apperror.NewValidation("invalid user id", nil)
	}
	user, err := s.repo.FindUserByID(ctx, uid)
	if err != nil {
		return dto.UserResponse{}, err
	}
	roleID, err := uuid.Parse(strings.TrimSpace(req.RoleID))
	if err != nil {
		return dto.UserResponse{}, apperror.NewValidation("invalid role_id", nil)
	}
	nextRole, err := s.repo.FindRoleByID(ctx, roleID)
	if err != nil {
		return dto.UserResponse{}, err
	}
	gates, err := normalizeGateTypes(req.AllowedGateTypes)
	if err != nil {
		return dto.UserResponse{}, err
	}

	wasSuperAdmin := user.Role != nil && user.Role.Code == "super_admin" && user.IsActive
	willRemainSuperAdmin := nextRole.Code == "super_admin" && req.IsActive
	if wasSuperAdmin && !willRemainSuperAdmin {
		count, countErr := s.repo.CountActiveSuperAdmins(ctx)
		if countErr != nil {
			return dto.UserResponse{}, countErr
		}
		if count <= 1 {
			return dto.UserResponse{}, apperror.NewValidation("cannot demote or suspend the last active Super Admin", nil)
		}
	}
	if user.ID.String() == actorUserID && !req.IsActive {
		return dto.UserResponse{}, apperror.NewValidation("cannot suspend your own active account", nil)
	}

	user.FullName = strings.TrimSpace(req.FullName)
	user.RoleID = nextRole.ID
	user.Role = nextRole
	user.AllowedSiteIDs = model.StringList(normalizeSiteCodes(req.AllowedSiteIDs))
	user.AllowedGateTypes = model.StringList(gates)
	user.IsActive = req.IsActive
	user.UpdatedAt = time.Now().UTC()
	if err := s.repo.UpdateUser(ctx, user); err != nil {
		return dto.UserResponse{}, err
	}
	return toUserResponse(user), nil
}

func (s *rbacService) ResetUserPassword(ctx context.Context, id string, req dto.ResetUserPasswordRequest) error {
	uid, err := uuid.Parse(strings.TrimSpace(id))
	if err != nil {
		return apperror.NewValidation("invalid user id", nil)
	}
	user, err := s.repo.FindUserByID(ctx, uid)
	if err != nil {
		return err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(req.NewPassword), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	user.PasswordHash = string(hash)
	user.UpdatedAt = time.Now().UTC()
	return s.repo.UpdateUser(ctx, user)
}

func (s *rbacService) DeleteUser(ctx context.Context, id string, actorUserID string) error {
	uid, err := uuid.Parse(strings.TrimSpace(id))
	if err != nil {
		return apperror.NewValidation("invalid user id", nil)
	}
	if uid.String() == actorUserID {
		return apperror.NewValidation("cannot delete your own active account", nil)
	}
	user, err := s.repo.FindUserByID(ctx, uid)
	if err != nil {
		return err
	}
	if user.Role != nil && user.Role.Code == "super_admin" && user.IsActive {
		count, countErr := s.repo.CountActiveSuperAdmins(ctx)
		if countErr != nil {
			return countErr
		}
		if count <= 1 {
			return apperror.NewValidation("cannot delete the last active Super Admin", nil)
		}
	}
	return s.repo.DeleteUser(ctx, uid)
}

func normalizePermissions(input []string) ([]string, error) {
	seen := make(map[string]struct{}, len(input))
	out := make([]string, 0, len(input))
	for _, raw := range input {
		perm := strings.TrimSpace(raw)
		if perm == "" {
			continue
		}
		if !model.IsValidPermission(perm) {
			return nil, apperror.NewValidation("unknown permission: "+perm, nil)
		}
		if _, dup := seen[perm]; dup {
			continue
		}
		seen[perm] = struct{}{}
		out = append(out, perm)
	}
	return out, nil
}

func normalizeSiteCodes(input []string) []string {
	seen := make(map[string]struct{}, len(input))
	out := make([]string, 0, len(input))
	for _, raw := range input {
		code := strings.TrimSpace(raw)
		if code == "" {
			continue
		}
		if _, dup := seen[code]; dup {
			continue
		}
		seen[code] = struct{}{}
		out = append(out, code)
	}
	return out
}

func normalizeGateTypes(input []string) ([]string, error) {
	seen := make(map[string]struct{}, len(input))
	out := make([]string, 0, len(input))
	for _, raw := range input {
		g := strings.TrimSpace(raw)
		if g == "" {
			continue
		}
		if _, ok := validGateTypes[g]; !ok {
			return nil, apperror.NewValidation("invalid gate_type scope: "+g, nil)
		}
		if _, dup := seen[g]; dup {
			continue
		}
		seen[g] = struct{}{}
		out = append(out, g)
	}
	return out, nil
}

func toRoleResponse(r *model.Role) dto.RoleResponse {
	perms := []string(r.Permissions)
	if perms == nil {
		perms = []string{}
	}
	return dto.RoleResponse{
		ID:          r.ID.String(),
		Code:        r.Code,
		Name:        r.Name,
		Description: r.Description,
		IsSystem:    r.IsSystem,
		Permissions: perms,
		CreatedAt:   r.CreatedAt,
		UpdatedAt:   r.UpdatedAt,
	}
}

func toUserResponse(u *model.User) dto.UserResponse {
	roleCode := ""
	roleName := ""
	perms := []string{}
	if u.Role != nil {
		roleCode = u.Role.Code
		roleName = u.Role.Name
		perms = []string(u.Role.Permissions)
	}
	sites := []string(u.AllowedSiteIDs)
	if sites == nil {
		sites = []string{}
	}
	gates := []string(u.AllowedGateTypes)
	if gates == nil {
		gates = []string{}
	}
	return dto.UserResponse{
		ID:               u.ID.String(),
		Username:         u.Username,
		FullName:         u.FullName,
		RoleID:           u.RoleID.String(),
		RoleCode:         roleCode,
		RoleName:         roleName,
		Permissions:      perms,
		AllowedSiteIDs:   sites,
		AllowedGateTypes: gates,
		IsActive:         u.IsActive,
		LastLoginAt:      u.LastLoginAt,
		CreatedAt:        u.CreatedAt,
		UpdatedAt:        u.UpdatedAt,
	}
}
