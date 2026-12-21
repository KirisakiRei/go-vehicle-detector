package service

import (
	"context"
	"io"
	"log/slog"
	"testing"
	"time"

	"github.com/google/uuid"

	"go-detector/backend-system/internal/dto"
	"go-detector/backend-system/internal/model"
	"go-detector/backend-system/pkg/apperror"
)

type fakeRBACRepo struct {
	roles map[uuid.UUID]model.Role
	users map[uuid.UUID]model.User
}

func newFakeRBACRepo() *fakeRBACRepo {
	return &fakeRBACRepo{
		roles: make(map[uuid.UUID]model.Role),
		users: make(map[uuid.UUID]model.User),
	}
}

func (f *fakeRBACRepo) ListRoles(_ context.Context) ([]model.Role, error) {
	out := make([]model.Role, 0, len(f.roles))
	for _, r := range f.roles {
		out = append(out, r)
	}
	return out, nil
}

func (f *fakeRBACRepo) FindRoleByID(_ context.Context, id uuid.UUID) (*model.Role, error) {
	r, ok := f.roles[id]
	if !ok {
		return nil, apperror.NewNotFound("role not found")
	}
	cp := r
	return &cp, nil
}

func (f *fakeRBACRepo) FindRoleByCode(_ context.Context, code string) (*model.Role, error) {
	for _, r := range f.roles {
		if r.Code == code {
			cp := r
			return &cp, nil
		}
	}
	return nil, apperror.NewNotFound("role not found")
}

func (f *fakeRBACRepo) CreateRole(_ context.Context, role *model.Role) error {
	for _, r := range f.roles {
		if r.Code == role.Code {
			return apperror.NewAlreadyExists("role code already exists")
		}
	}
	f.roles[role.ID] = *role
	return nil
}

func (f *fakeRBACRepo) UpdateRole(_ context.Context, role *model.Role) error {
	f.roles[role.ID] = *role
	return nil
}

func (f *fakeRBACRepo) DeleteRole(_ context.Context, id uuid.UUID) error {
	delete(f.roles, id)
	return nil
}

func (f *fakeRBACRepo) CountUsersByRoleID(_ context.Context, roleID uuid.UUID) (int64, error) {
	var n int64
	for _, u := range f.users {
		if u.RoleID == roleID {
			n++
		}
	}
	return n, nil
}

func (f *fakeRBACRepo) ListUsers(_ context.Context) ([]model.User, error) {
	out := make([]model.User, 0, len(f.users))
	for _, u := range f.users {
		cp := u
		if r, ok := f.roles[u.RoleID]; ok {
			rc := r
			cp.Role = &rc
		}
		out = append(out, cp)
	}
	return out, nil
}

func (f *fakeRBACRepo) FindUserByID(_ context.Context, id uuid.UUID) (*model.User, error) {
	u, ok := f.users[id]
	if !ok {
		return nil, apperror.NewNotFound("user not found")
	}
	cp := u
	if r, ok := f.roles[u.RoleID]; ok {
		rc := r
		cp.Role = &rc
	}
	return &cp, nil
}

func (f *fakeRBACRepo) FindUserByUsername(_ context.Context, username string) (*model.User, error) {
	for _, u := range f.users {
		if u.Username == username {
			cp := u
			if r, ok := f.roles[u.RoleID]; ok {
				rc := r
				cp.Role = &rc
			}
			return &cp, nil
		}
	}
	return nil, apperror.NewNotFound("user not found")
}

func (f *fakeRBACRepo) CreateUser(_ context.Context, user *model.User) error {
	for _, u := range f.users {
		if u.Username == user.Username {
			return apperror.NewAlreadyExists("username already exists")
		}
	}
	f.users[user.ID] = *user
	return nil
}

func (f *fakeRBACRepo) UpdateUser(_ context.Context, user *model.User) error {
	f.users[user.ID] = *user
	return nil
}

func (f *fakeRBACRepo) UpdateLastLogin(_ context.Context, userID uuid.UUID, at time.Time) error {
	if u, ok := f.users[userID]; ok {
		u.LastLoginAt = &at
		f.users[userID] = u
	}
	return nil
}

func (f *fakeRBACRepo) DeleteUser(_ context.Context, id uuid.UUID) error {
	delete(f.users, id)
	return nil
}

func (f *fakeRBACRepo) CountUsers(_ context.Context) (int64, error) {
	return int64(len(f.users)), nil
}

func (f *fakeRBACRepo) CountActiveSuperAdmins(_ context.Context) (int64, error) {
	var n int64
	for _, u := range f.users {
		if !u.IsActive {
			continue
		}
		if r, ok := f.roles[u.RoleID]; ok && r.Code == "super_admin" {
			n++
		}
	}
	return n, nil
}

func TestRBACServiceDefaultsAuthAndProtections(t *testing.T) {
	repo := newFakeRBACRepo()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	svc := NewRBACService(repo, logger)
	ctx := context.Background()

	if err := svc.EnsureDefaults(ctx, "admin", "SuperSecret123!"); err != nil {
		t.Fatalf("EnsureDefaults failed: %v", err)
	}

	adminUser, err := svc.Authenticate(ctx, "admin", "SuperSecret123!")
	if err != nil {
		t.Fatalf("Authenticate valid admin failed: %v", err)
	}
	if adminUser.RoleCode != "super_admin" {
		t.Fatalf("expected super_admin role, got %q", adminUser.RoleCode)
	}

	if _, err := svc.Authenticate(ctx, "admin", "wrong-password"); err == nil {
		t.Fatalf("expected wrong password to fail")
	}

	// Cannot delete the last active super admin.
	if err := svc.DeleteUser(ctx, adminUser.ID, uuid.NewString()); err == nil {
		t.Fatalf("expected deleting last super admin to fail")
	}

	// Create custom role and scoped motorcycle operator.
	customRole, err := svc.CreateRole(ctx, dto.CreateRoleRequest{
		Code:        "motor_ops",
		Name:        "Motorcycle Operator",
		Permissions: []string{model.PermDashboardView, model.PermLiveMonitorView, model.PermEventsView},
	})
	if err != nil {
		t.Fatalf("CreateRole failed: %v", err)
	}

	motorOp, err := svc.CreateUser(ctx, dto.CreateUserRequest{
		Username:         "op_motor_podomoro",
		FullName:         "Operator Motor Podomoro",
		Password:         "MotorPass123!",
		RoleID:           customRole.ID,
		AllowedSiteIDs:   []string{"site-mall-podomoro"},
		AllowedGateTypes: []string{model.GateTypeMotorcycle},
	})
	if err != nil {
		t.Fatalf("CreateUser scoped operator failed: %v", err)
	}

	principal, err := svc.ResolvePrincipal(ctx, motorOp.ID)
	if err != nil {
		t.Fatalf("ResolvePrincipal failed: %v", err)
	}
	if principal.IsSuperAdmin {
		t.Fatalf("operator must not be super admin")
	}
	if !principal.HasPermission(model.PermLiveMonitorView) || principal.HasPermission(model.PermUsersDelete) {
		t.Fatalf("unexpected permissions on operator principal")
	}
	if !principal.HasSiteAccess("site-mall-podomoro") || principal.HasSiteAccess("site-other") {
		t.Fatalf("unexpected site scope check")
	}
	if !principal.HasGateAccess(model.GateTypeMotorcycle) || principal.HasGateAccess(model.GateTypeFourWheeler) {
		t.Fatalf("unexpected gate scope check")
	}

	// Reject invalid gate type.
	if _, err := svc.CreateUser(ctx, dto.CreateUserRequest{
		Username:         "bad_scope",
		FullName:         "Bad Scope",
		Password:         "ValidPass123!",
		RoleID:           customRole.ID,
		AllowedGateTypes: []string{"helicopter"},
	}); err == nil {
		t.Fatalf("expected invalid gate_type to be rejected")
	}

	// Cannot delete role while assigned to a user.
	if err := svc.DeleteRole(ctx, customRole.ID); err == nil {
		t.Fatalf("expected deleting assigned role to fail")
	}

	// Scope context round-trip.
	scopedCtx := model.WithAccessScope(ctx, model.AccessScope{
		SiteCodes: []string{"site-mall-podomoro"},
		GateTypes: []string{model.GateTypeMotorcycle},
	})
	gotScope := model.AccessScopeFromContext(scopedCtx)
	if !gotScope.HasSite("site-mall-podomoro") || gotScope.HasSite("site-x") || !gotScope.HasGate(model.GateTypeMotorcycle) {
		t.Fatalf("unexpected context scope round-trip: %+v", gotScope)
	}
}
