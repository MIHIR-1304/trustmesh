"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest } from "./api";
import type { AuthSession, Organization, User } from "./types";

export interface LiveEventMessage {
  type: string;
  timestamp?: string;
  payload?: Record<string, unknown>;
}

interface AuthContextValue {
  user: User | null;
  organization: Organization | null;
  loading: boolean;
  wsConnected: boolean;
  lastLiveEvent: LiveEventMessage | null;
  refreshSession: () => Promise<void>;
  signOut: () => Promise<void>;
  setSessionData: (session: AuthSession) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [loading, setLoading] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);
  const [lastLiveEvent, setLastLiveEvent] = useState<LiveEventMessage | null>(null);

  const setSessionData = useCallback((session: AuthSession) => {
    setUser(session.user);
    setOrganization(session.organization);
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const data = await apiRequest<AuthSession>("/auth/me");
      setUser(data.user);
      setOrganization(data.organization);
    } catch {
      setUser(null);
      setOrganization(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    if (!user || typeof window === "undefined") {
      setWsConnected(false);
      return;
    }

    const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const defaultWsBase =
      window.location.port === "3000" &&
      (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
        ? `${wsProto}//${window.location.hostname}:8000`
        : `${wsProto}//${window.location.host}`;
    const wsBase = process.env.NEXT_PUBLIC_WS_URL || defaultWsBase;
    let socket: WebSocket | null = null;
    let alive = true;

    try {
      socket = new WebSocket(`${wsBase}/api/v1/ws/events`);
      socket.onopen = () => {
        if (alive) setWsConnected(true);
      };
      socket.onclose = () => {
        if (alive) setWsConnected(false);
      };
      socket.onerror = () => {
        if (alive) setWsConnected(false);
      };
      socket.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(evt.data) as LiveEventMessage;
          if (parsed.type !== "pong") {
            setLastLiveEvent(parsed);
          }
        } catch {
          // ignore malformed frames
        }
      };
    } catch {
      setWsConnected(false);
    }

    return () => {
      alive = false;
      socket?.close();
    };
  }, [user]);

  const signOut = useCallback(async () => {
    try {
      await apiRequest("/auth/logout", { method: "POST" });
    } finally {
      setUser(null);
      setOrganization(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        organization,
        loading,
        wsConnected,
        lastLiveEvent,
        refreshSession,
        signOut,
        setSessionData,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
