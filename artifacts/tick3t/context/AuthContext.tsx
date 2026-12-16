import { TICK3T_API_URL } from '@/constants/api';
import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { setBaseUrl, setAuthTokenGetter } from '@workspace/api-client-react';

const API = TICK3T_API_URL;
type Tokens = {accessToken: string; refreshToken: string};
type ServerUser = {id: string; email: string; profile?: {displayName?: string; avatarUrl?: string}};
const REFRESH_KEY = 'tick3t.session.refresh';
async function saveRefresh(value: string) {
  if (Platform.OS !== 'web') await SecureStore.setItemAsync(REFRESH_KEY, value);
}
async function clearRefresh() {
  if (Platform.OS !== 'web') await SecureStore.deleteItemAsync(REFRESH_KEY);
}
let tokens: Tokens | null = null;
let renewal: Promise<Tokens> | null = null;
async function request<T>(path: string, body?: object, method = body ? 'POST' : 'GET'): Promise<T> {
  const response = await fetch(API + path, {method, headers: {...(body ? {'Content-Type':'application/json'} : {}), ...(tokens ? {Authorization:'Bearer '+tokens.accessToken} : {})}, ...(body ? {body:JSON.stringify(body)} : {})});
  if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.error || 'Request failed'); }
  if (response.status === 204) return undefined as T;
  return response.json();
}
export async function requestPasswordReset(email: string) {
  await request('/auth/forgot-password', { email });
}
setBaseUrl(API, '/api');
async function getAccessToken() {
  const current = tokens;
  if (!current) return null;
  // Refresh on a conservative interval without depending on native base64 decoding.
  if (Date.now() < renewAt) return current.accessToken;
  if (!renewal) renewal = request<Tokens>('/auth/refresh', {refreshToken:current.refreshToken}).then(async next => {
    if (tokens !== current) throw new Error('Session changed');
    await saveRefresh(next.refreshToken);
    tokens = next; renewAt = Date.now() + 10*60*1000; return next;
  }).finally(() => {renewal = null;});
  return (await renewal).accessToken;
}
setAuthTokenGetter(getAccessToken);

export async function authenticatedRequest<T>(path: string, body?: object, method?: string): Promise<T> {
  if (!(await getAccessToken()) || !tokens) throw new Error('Sign in first');
  return request<T>(path, body, method);
}

export async function uploadProfileBanner(body: FormData) {
  const token = await getAccessToken();
  if (!token) throw new Error('Sign in first');
  const response = await fetch(API + '/users/me/banner', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token }, body,
  });
  if (!response.ok) throw new Error('Could not upload the profile banner');
  return response.json() as Promise<{ bannerUrl: string }>;
}

export function authenticatedGet<T>(path: string): Promise<T> {
  return authenticatedRequest<T>(path);
}
let renewAt = 0;
function mapUser(u: ServerUser): AuthUser {
  return {id:u.id,email:u.email,name:u.profile?.displayName || u.email,avatar:u.profile?.avatarUrl};
}

const AUTH_KEY = 'tick3t.auth.user';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  avatar?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  isAuthenticated: false,
  isLoading: true,
  signIn: async () => {},
  signUp: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function restore() {
      await AsyncStorage.removeItem(AUTH_KEY);
      if (Platform.OS === 'web') return;
      const refreshToken = await SecureStore.getItemAsync(REFRESH_KEY);
      if (!refreshToken) return;
      const next = await request<Tokens>('/auth/refresh', {refreshToken});
      await saveRefresh(next.refreshToken);
      tokens = next;
      renewAt = Date.now() + 10*60*1000;
      const profile = await request<ServerUser>('/users/me');
      if (active) setUser(mapUser(profile));
    }
    restore().catch(async () => { tokens = null; await clearRefresh().catch(() => {}); }).finally(() => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const result = await request<Tokens & {user:ServerUser}>('/auth/login', {email,password});
    await saveRefresh(result.refreshToken);
    tokens = {accessToken:result.accessToken,refreshToken:result.refreshToken};
    renewAt = Date.now() + 10*60*1000;
    setUser(mapUser(result.user));
  }, []);

  const signUp = useCallback(async (name: string, email: string, password: string) => {
    const result = await request<Tokens & {user:ServerUser}>('/auth/register', {displayName:name,email,password,role:'user'});
    await saveRefresh(result.refreshToken);
    tokens = {accessToken:result.accessToken,refreshToken:result.refreshToken};
    renewAt = Date.now() + 10*60*1000;
    setUser(mapUser(result.user));
  }, []);

  const signOut = useCallback(async () => {
    try {
      if (renewal) await renewal.catch(() => {});
      if (tokens) await request('/auth/logout', {refreshToken:tokens.refreshToken});
    } finally {
      tokens = null; renewAt = 0;
      setUser(null);
      await clearRefresh();
      await AsyncStorage.removeItem(AUTH_KEY);
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, isAuthenticated: !!user, isLoading, signIn, signUp, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
