import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  AUTH_UNAUTHORIZED_EVENT,
  apiClient,
  clearAuthToken,
  getAuthToken,
  setAuthToken,
} from "../../api/client";
import { NotFoundPage, ServerErrorPage } from "../../components/ui/ErrorPages";
import { useI18n } from "../../lib/i18n";
import { ALL_PERMISSIONS, type AuthUser, LOCAL_DEV_USER } from "./authTypes";
import { LoginPage } from "./LoginPage";

const KNOWN_APP_PATH_PATTERNS = [
  /^\/$/,
  /^\/live$/,
  /^\/cameras$/,
  /^\/cameras\/[^/]+\/calibrate$/,
  /^\/events$/,
  /^\/sites$/,
  /^\/system$/,
  /^\/users$/,
  /^\/lab$/,
];

function isKnownAppPath(pathname: string): boolean {
  return KNOWN_APP_PATH_PATTERNS.some((pattern) => pattern.test(pathname));
}

interface AuthStatusResponse {
  auth_enabled: boolean;
}

interface MeResponse {
  auth_enabled: boolean;
  user: AuthUser;
}

interface LoginResponse {
  username: string;
  access_token: string;
  expires_at?: string;
  user?: AuthUser;
}

export interface AuthContextValue {
  authEnabled: boolean;
  user: AuthUser;
  isSuperAdmin: boolean;
  can: (permission: string) => boolean;
  canAny: (...permissions: string[]) => boolean;
  logout: () => void;
  refreshProfile: () => Promise<void>;
}

const defaultAuthContext: AuthContextValue = {
  authEnabled: false,
  user: LOCAL_DEV_USER,
  isSuperAdmin: true,
  can: () => true,
  canAny: () => true,
  logout: () => {},
  refreshProfile: async () => {},
};

const AuthContext = createContext<AuthContextValue>(defaultAuthContext);

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}

export function AuthGate({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const [checking, setChecking] = useState(true);
  const [authEnabled, setAuthEnabled] = useState(false);
  const [authenticated, setAuthenticated] = useState(() => Boolean(getAuthToken()));
  const [user, setUser] = useState<AuthUser>(LOCAL_DEV_USER);

  const loadCurrentUser = useCallback(async () => {
    const res = await apiClient.get<MeResponse>("/api/v1/auth/me");
    setUser(res.user);
    return res.user;
  }, []);

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        const res = await apiClient.get<AuthStatusResponse>("/api/v1/auth/status");
        if (!active) return;
        const enabled = Boolean(res.auth_enabled);
        setAuthEnabled(enabled);

        if (!enabled) {
          setUser(LOCAL_DEV_USER);
          setAuthenticated(true);
          return;
        }

        if (getAuthToken()) {
          try {
            const res = await apiClient.get<MeResponse>("/api/v1/auth/me");
            if (!active) return;
            setUser(res.user);
            setAuthenticated(true);
          } catch {
            if (!active) return;
            clearAuthToken();
            setAuthenticated(false);
          }
        } else {
          setAuthenticated(false);
        }
      } catch {
        // Keep local dev / offline preview unblocked when status endpoint is unreachable.
        if (active) {
          setAuthEnabled(false);
          setUser(LOCAL_DEV_USER);
          setAuthenticated(true);
        }
      } finally {
        if (active) {
          setChecking(false);
        }
      }
    }

    void bootstrap();

    const onUnauthorized = () => {
      clearAuthToken();
      queryClient.clear();
      setAuthEnabled(true);
      setAuthenticated(false);
      setUser(LOCAL_DEV_USER);
    };
    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, onUnauthorized);
    return () => {
      active = false;
      window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, onUnauthorized);
    };
  }, [queryClient]);

  const handleLogin = useCallback(
    async (username: string, password: string) => {
      const res = await apiClient.post<LoginResponse>("/api/v1/auth/login", {
        username,
        password,
      });
      if (res.access_token) {
        setAuthToken(res.access_token);
      }
      queryClient.clear();
      if (res.user) {
        setUser(res.user);
      } else {
        try {
          await loadCurrentUser();
        } catch {
          setUser({
            ...LOCAL_DEV_USER,
            username: res.username || username,
            full_name: res.username || username,
            permissions: [...ALL_PERMISSIONS],
          });
        }
      }
      if (!isKnownAppPath(location.pathname)) {
        navigate("/", { replace: true });
      }
      setAuthenticated(true);
    },
    [loadCurrentUser, location.pathname, navigate, queryClient],
  );

  const logout = useCallback(() => {
    clearAuthToken();
    queryClient.clear();
    setUser(LOCAL_DEV_USER);
    if (authEnabled) {
      setAuthenticated(false);
    }
    navigate("/", { replace: true });
  }, [authEnabled, navigate, queryClient]);

  const refreshProfile = useCallback(async () => {
    if (!authEnabled || !getAuthToken()) return;
    await loadCurrentUser();
  }, [authEnabled, loadCurrentUser]);

  const contextValue = useMemo<AuthContextValue>(() => {
    const isSuperAdmin = !authEnabled || user.role_code === "super_admin";
    const permSet = new Set(user.permissions ?? []);
    const can = (permission: string) => isSuperAdmin || permSet.has(permission);
    const canAny = (...permissions: string[]) =>
      isSuperAdmin || permissions.some((p) => permSet.has(p));

    return {
      authEnabled,
      user,
      isSuperAdmin,
      can,
      canAny,
      logout,
      refreshProfile,
    };
  }, [authEnabled, user, logout, refreshProfile]);

  if (checking) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[var(--surface-canvas)] text-sm text-[var(--ink-secondary)]">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-[var(--border-strong)] border-t-[var(--navy)]" />
        <span>{t("state.loadingDefault")}</span>
      </div>
    );
  }

  if (authEnabled && !authenticated) {
    if (location.pathname === "/500") {
      return <ServerErrorPage fullScreen />;
    }
    if (!isKnownAppPath(location.pathname)) {
      return <NotFoundPage fullScreen isAuthenticated={false} />;
    }
    return <LoginPage onLogin={handleLogin} />;
  }

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>;
}
