import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { claimPendingFor, clearAllPending } from '../shared/pendingRequest';
import {
  apiRequest,
  branchStorageKey,
  clearSessionTokens,
  getRefreshToken,
  refreshSession,
  setSessionTokens,
  setUnauthorizedHandler,
} from '../api/client';

export type Branch = {
  id: string;
  code: string;
  name: string;
  timezone?: string;
  currency?: string;
  isActive?: boolean;
};

export type BranchPermission = { branchId: string | null; permissions: string[] };

export type AuthenticatedUser = {
  id: string;
  fullName?: string | null;
  phone?: string | null;
  roles: string[];
  permissions: string[];
  branchPermissions?: BranchPermission[];
  mustChangePassword?: boolean;
  // HR-STAFF-02: the screen to open after sign-in (a DashboardSection key), when the role may open it.
  defaultHomePage?: string | null;
};

type AuthStatus = 'checking' | 'anonymous' | 'password-change' | 'select-branch' | 'authenticated';

type LoginCredentials = {
  login: string;
  password: string;
};

type PasswordChange = {
  currentPassword: string;
  newPassword: string;
};

type AuthContextValue = {
  status: AuthStatus;
  user: AuthenticatedUser | null;
  branches: Branch[];
  branchId: string | null;
  message: string | null;
  isOwner: boolean;
  hasPermission: (permission: string) => boolean;
  login: (credentials: LoginCredentials) => Promise<void>;
  selectBranch: (branchId: string) => void;
  switchBranch: (branchId: string) => void;
  changePassword: (input: PasswordChange) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('checking');
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const restoreStarted = useRef(false);

  const becomeAnonymous = useCallback((nextMessage: string | null = null) => {
    clearSessionTokens();
    // Requests kept for a retry (a sale or registration with no answer) never outlive the session.
    clearAllPending();
    setUser(null);
    setBranches([]);
    setBranchId(null);
    setMessage(nextMessage);
    setStatus('anonymous');
  }, []);

  const loadIdentity = useCallback(async (forceBranchChoice: boolean) => {
    const currentUser = await apiRequest<AuthenticatedUser>('/auth/me');
    claimPendingFor(currentUser.id);
    setUser(currentUser);

    if (currentUser.mustChangePassword) {
      setBranches([]);
      setBranchId(null);
      setStatus('password-change');
      return;
    }

    const availableBranches = await apiRequest<Branch[]>('/branches');
    setBranches(availableBranches);
    const isOwner = currentUser.roles.includes('OWNER');
    const savedBranchId = sessionStorage.getItem(branchStorageKey);
    const savedBranchIsAllowed = availableBranches.some((branch) => branch.id === savedBranchId);

    if (!isOwner && forceBranchChoice) {
      setBranchId(null);
      setStatus('select-branch');
      return;
    }

    if (!isOwner && !savedBranchIsAllowed) {
      setBranchId(null);
      setStatus('select-branch');
      return;
    }

    const nextBranchId = savedBranchIsAllowed
      ? savedBranchId
      : availableBranches[0]?.id ?? null;

    setBranchId(nextBranchId);
    if (nextBranchId) sessionStorage.setItem(branchStorageKey, nextBranchId);
    setStatus('authenticated');
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => becomeAnonymous('انتهت الجلسة. سجّل الدخول من جديد.'));
    return () => setUnauthorizedHandler(null);
  }, [becomeAnonymous]);

  useEffect(() => {
    if (restoreStarted.current) return;
    restoreStarted.current = true;

    async function restore() {
      if (!getRefreshToken()) {
        setStatus('anonymous');
        return;
      }
      try {
        const refreshed = await refreshSession();
        if (!refreshed) {
          becomeAnonymous();
          return;
        }
        await loadIdentity(false);
      } catch {
        becomeAnonymous('تعذر استعادة الجلسة. سجّل الدخول مرة أخرى.');
      }
    }

    void restore();
  }, [becomeAnonymous, loadIdentity]);

  const login = useCallback(async (credentials: LoginCredentials) => {
    setStatus('checking');
    setMessage(null);
    try {
      const tokens = await apiRequest<{ accessToken: string; refreshToken: string }>('/auth/staff/login', {
        method: 'POST',
        body: credentials,
        authenticated: false,
      });
      setSessionTokens(tokens);
      await loadIdentity(true);
    } catch (error) {
      clearSessionTokens();
      setStatus('anonymous');
      setMessage(error instanceof Error ? error.message : 'تعذر تسجيل الدخول.');
    }
  }, [loadIdentity]);

  const selectBranch = useCallback((selectedBranchId: string) => {
    const allowed = branches.some((branch) => branch.id === selectedBranchId);
    if (status !== 'select-branch' || !allowed) {
      setMessage('اختر فرعًا متاحًا لحسابك.');
      return;
    }
    sessionStorage.setItem(branchStorageKey, selectedBranchId);
    setBranchId(selectedBranchId);
    setMessage(null);
    setStatus('authenticated');
  }, [branches, status]);

  const hasPermission = useCallback((permission: string) => {
    if (!user) return false;
    if (!Array.isArray(user.branchPermissions)) return user.permissions.includes(permission);
    if (!branchId) return user.branchPermissions.some((grant) => grant.branchId === null && grant.permissions.includes(permission));
    return user.branchPermissions.some((grant) =>
      (grant.branchId === null || grant.branchId === branchId) && grant.permissions.includes(permission),
    );
  }, [user, branchId]);

  const switchBranch = useCallback((selectedBranchId: string) => {
    if (!user?.roles.includes('OWNER')) return;
    if (!branches.some((branch) => branch.id === selectedBranchId)) return;
    sessionStorage.setItem(branchStorageKey, selectedBranchId);
    setBranchId(selectedBranchId);
  }, [branches, user]);

  const changePassword = useCallback(async (input: PasswordChange) => {
    setMessage(null);
    try {
      await apiRequest('/auth/password', {
        method: 'POST',
        body: input,
        retryOnUnauthorized: false,
      });
      becomeAnonymous('تم تغيير كلمة المرور. سجّل الدخول باستخدام كلمة المرور الجديدة.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'تعذر تغيير كلمة المرور.');
    }
  }, [becomeAnonymous]);

  const logout = useCallback(async () => {
    const refreshToken = getRefreshToken();
    if (refreshToken) {
      try {
        await apiRequest('/auth/logout', {
          method: 'POST',
          body: { refreshToken },
          retryOnUnauthorized: false,
        });
      } catch {
        // Local logout must complete even if the network is unavailable.
      }
    }
    becomeAnonymous();
  }, [becomeAnonymous]);

  const value = useMemo<AuthContextValue>(() => ({
    status,
    user,
    branches,
    branchId,
    message,
    isOwner: user?.roles.includes('OWNER') ?? false,
    hasPermission,
    login,
    selectBranch,
    switchBranch,
    changePassword,
    logout,
  }), [status, user, branches, branchId, message, login, selectBranch, switchBranch, changePassword, logout, hasPermission]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}