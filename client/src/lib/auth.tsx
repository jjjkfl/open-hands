import { createContext, useContext, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from './api';
import type { MeResponse, Permissions, Role } from './types';

type AuthValue = {
  me: MeResponse | null;
  user: MeResponse['user'] | null;
  loading: boolean;
  error: Error | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  can: (permission: keyof Permissions) => boolean;
  hasRole: (...roles: Role[]) => boolean;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery<MeResponse | null, Error>({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        return await api.get<MeResponse>('/auth/me');
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    retry: false,
    staleTime: 30_000,
  });

  useEffect(() => {
    const handler = () => {
      queryClient.setQueryData(['me'], null);
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
    };
    window.addEventListener('karya:unauthorized', handler);
    return () => window.removeEventListener('karya:unauthorized', handler);
  }, [queryClient]);

  const value = useMemo<AuthValue>(
    () => ({
      me: data ?? null,
      user: data?.user ?? null,
      loading: isLoading,
      error: error ?? null,
      login: async (email, password) => {
        await api.post('/auth/login', { email, password });
        await queryClient.invalidateQueries();
        await queryClient.refetchQueries({ queryKey: ['me'] });
      },
      logout: async () => {
        try {
          await api.post('/auth/logout');
        } finally {
          queryClient.setQueryData(['me'], null);
          queryClient.clear();
        }
      },
      refresh: async () => {
        await queryClient.invalidateQueries();
        await queryClient.refetchQueries({ queryKey: ['me'] });
      },
      can: (permission) => Boolean(data?.user?.permissions?.[permission]),
      hasRole: (...roles) => Boolean(data?.user && roles.includes(data.user.role)),
    }),
    [data, isLoading, error, queryClient]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export const HR_ROLES: Role[] = ['super_admin', 'hr_manager'];
export const MANAGER_ROLES: Role[] = ['super_admin', 'hr_manager', 'department_manager'];
