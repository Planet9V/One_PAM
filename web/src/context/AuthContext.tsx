"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { AuthPrincipal, LoginResponse, fetchMe, loginLocal, logoutAirlock } from "@/lib/api";

interface AuthContextValue {
  principal: AuthPrincipal | null;
  loading: boolean;
  loginModalOpen: boolean;
  mfaStepUpRequired: boolean;
  openLoginModal: () => void;
  closeLoginModal: () => void;
  signIn: (username: string, password: string, totpCode?: string) => Promise<LoginResponse>;
  signOut: () => Promise<void>;
  refreshPrincipal: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [principal, setPrincipal] = useState<AuthPrincipal | null>(null);
  const [loading, setLoading] = useState(true);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [mfaStepUpRequired, setMfaStepUpRequired] = useState(false);

  const refreshPrincipal = useCallback(async () => {
    try {
      const me = await fetchMe();
      setPrincipal(me);
    } catch {
      setPrincipal(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshPrincipal();
    const handleUnauthorized = () => {
      setPrincipal(null);
      setLoginModalOpen(true);
    };
    window.addEventListener("airlock:unauthorized", handleUnauthorized);
    return () => window.removeEventListener("airlock:unauthorized", handleUnauthorized);
  }, [refreshPrincipal]);

  const signIn = async (username: string, password: string, totpCode?: string) => {
    const res = await loginLocal(username, password, totpCode);
    if (res.mfa_required) {
      setMfaStepUpRequired(true);
      return res;
    }
    setMfaStepUpRequired(false);
    setLoginModalOpen(false);
    await refreshPrincipal();
    return res;
  };

  const signOut = async () => {
    try {
      await logoutAirlock();
    } finally {
      setPrincipal(null);
      setMfaStepUpRequired(false);
      await refreshPrincipal();
    }
  };

  return (
    <AuthContext.Provider
      value={{
        principal,
        loading,
        loginModalOpen,
        mfaStepUpRequired,
        openLoginModal: () => setLoginModalOpen(true),
        closeLoginModal: () => {
          setMfaStepUpRequired(false);
          setLoginModalOpen(false);
        },
        signIn,
        signOut,
        refreshPrincipal,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
