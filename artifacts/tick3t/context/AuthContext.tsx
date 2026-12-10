import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { setBaseUrl, setAuthTokenGetter } from '@workspace/api-client-react';

const API = 'https://api.tick3t.club';
type Tokens = {accessToken: string; refreshToken: string};
type ServerUser = {id: string; email: string; profile?: {displayName?: string; avatarUrl?: string}};
let tokens: Tokens | null = null;
let renewal: Promise<Tokens> | null = null;
async function request<T>(path: string, body?: object): Promise<T> {
  const response = await fetch(API + path, {method: body ? 'POST' : 'GET', headers: {...(body ? {'Content-Type':'application/json'} : {}), ...(tokens ? {Authorization:'Bearer '+tokens.accessToken} : {})}, ...(body ? {body:JSON.stringify(body)} : {})});
  if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.error || 'Request failed'); }
  return response.json();
}
setBaseUrl('https://tick3t.club');
setAuthTokenGetter(async () => {
  const current = tokens;
  if (!current) return null;
  // Refresh on a conservative interval without depending on native base64 decoding.
  if (Date.now() < renewAt) return current.accessToken;
  if (!renewal) renewal = request<Tokens>('/auth/refresh', {refreshToken:current.refreshToken}).then(next => {
    if (tokens !== current) throw new Error('Session changed');
    tokens = next; renewAt = Date.now() + 10*60*1000; return next;
  }).finally(() => {renewal = null;});
  return (await renewal).accessToken;
});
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
    AsyncStorage.removeItem(AUTH_KEY).catch(() => {}).finally(() => setIsLoading(false));
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const result = await request<Tokens & {user:ServerUser}>('/auth/login', {email,password});
    tokens = {accessToken:result.accessToken,refreshToken:result.refreshToken};
    renewAt = Date.now() + 10*60*1000;
    setUser(mapUser(result.user));
  }, []);

  const signUp = useCallback(async (name: string, email: string, password: string) => {
    const result = await request<Tokens & {user:ServerUser}>('/auth/register', {displayName:name,email,password,role:'user'});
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
      await AsyncStorage.removeItem(AUTH_KEY);
      setUser(null);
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
