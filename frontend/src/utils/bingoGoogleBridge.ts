import type { User } from "@supabase/supabase-js";

import { linkBingoGoogleUser } from "../api/bingo_api";
import { getSupabaseClient } from "../lib/supabaseClient";
import {
  normalizeAuthEmail,
  setAuthSession,
  type AuthSession,
} from "./authSession";
import { clearLegacyLocalLoginStorage } from "./legacyAuthStorage";

export type BingoGoogleProfile = {
  avatarUrl?: string;
  /** The name on the Google profile; empty when Google provides none. */
  displayName: string;
  email: string;
};

export type BingoGoogleBridgeResult = {
  authSession: AuthSession;
  googleProfile: BingoGoogleProfile;
  isNewUser: boolean;
};

const bridgeInitializationByUser = new Map<string, Promise<BingoGoogleBridgeResult>>();

const pickString = (value: unknown) => (typeof value === "string" ? value.trim() : "");

const toBingoGoogleProfile = (user: User): BingoGoogleProfile => {
  const email = pickString(user.email);
  if (!email) {
    throw new Error("Google 계정 이메일을 확인하지 못했습니다.");
  }

  const metadata = user.user_metadata ?? {};
  // No fallback to the email: it must not be offered as a participant's name.
  const displayName =
    pickString(metadata.full_name) ||
    pickString(metadata.name) ||
    pickString(user.identities?.[0]?.identity_data?.full_name);

  const avatarUrl =
    pickString(metadata.avatar_url) || pickString(user.identities?.[0]?.identity_data?.avatar_url);

  return {
    avatarUrl: avatarUrl || undefined,
    displayName,
    email,
  };
};

const initializeBingoGoogleBridge = async (
  user: User,
  eventSlug?: string
): Promise<BingoGoogleBridgeResult> => {
  const googleProfile = toBingoGoogleProfile(user);
  const supabase = getSupabaseClient();
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error || !session || session.user.id !== user.id) {
    throw new Error("Google 로그인 상태가 변경되었습니다. 다시 로그인해 주세요.");
  }

  let identityChanged = false;
  const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => {
    if (next?.user.id !== user.id) identityChanged = true;
  });
  try {
    const metadata = user.user_metadata ?? {};
    const loginId = pickString(metadata.event_bingo_login_id);
    const password = pickString(metadata.event_bingo_bridge_key);
    const result = await linkBingoGoogleUser(session.access_token, {
      ...(eventSlug ? { event_slug: eventSlug } : {}),
      ...(loginId && password ? { legacy_login_id: loginId, legacy_password: password } : {}),
    });
    const { data: { session: current } } = await supabase.auth.getSession();
    if (identityChanged || current?.user.id !== user.id) {
      throw new Error("Google 로그인 상태가 변경되었습니다. 다시 로그인해 주세요.");
    }
    if (!result.ok || result.user_id == null || !result.login_id ||
        !Number.isInteger(result.account_id) || typeof result.is_new_user !== "boolean") {
      throw new Error(result.message || "빙고 계정 정보를 확인하지 못했습니다.");
    }
    const authSession: AuthSession = {
      userId: String(result.user_id),
      accountId: result.account_id,
      googleUserId: user.id,
      userName: pickString(result.user_name),
      loginId: result.login_id,
      userEmail: normalizeAuthEmail(result.user_email) || undefined,
    };
    clearLegacyLocalLoginStorage();
    setAuthSession(authSession);
    return { authSession, googleProfile, isNewUser: result.is_new_user };
  } finally {
    subscription.unsubscribe();
  }
};

export const ensureBingoGoogleBridge = (
  user: User,
  eventSlug?: string
): Promise<BingoGoogleBridgeResult> => {
  const userKey = pickString(user.id) || pickString(user.email);
  const initializationKey = `${userKey}:${eventSlug ?? ""}`;
  const pendingInitialization = bridgeInitializationByUser.get(initializationKey);
  if (pendingInitialization) {
    return pendingInitialization;
  }

  const initialization = initializeBingoGoogleBridge(user, eventSlug).finally(() => {
    if (bridgeInitializationByUser.get(initializationKey) === initialization) {
      bridgeInitializationByUser.delete(initializationKey);
    }
  });
  bridgeInitializationByUser.set(initializationKey, initialization);
  return initialization;
};
