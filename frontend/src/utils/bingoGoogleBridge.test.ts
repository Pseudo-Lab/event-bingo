import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  link: vi.fn(), set: vi.fn(), getSession: vi.fn(), updateUser: vi.fn(),
  unsubscribe: vi.fn(), onAuthStateChange: vi.fn(),
}));
vi.mock("../api/bingo_api", () => ({ linkBingoGoogleUser: mocks.link }));
vi.mock("./authSession", () => ({
  setAuthSession: mocks.set,
  getAuthSession: () => ({ googleUserId: "google-a" }),
  normalizeAuthEmail: (value?: string) => value?.trim() ?? "",
}));
vi.mock("./legacyAuthStorage", () => ({ clearLegacyLocalLoginStorage: vi.fn() }));
vi.mock("../lib/supabaseClient", () => ({
  getSupabaseClient: () => ({ auth: mocks }),
  maybeGetSupabaseClient: () => ({ auth: mocks }),
}));
import { ensureBingoGoogleBridge } from "./bingoGoogleBridge";

const user = {
  id: "google-a", email: "profile@example.com",
  user_metadata: { event_bingo_login_id: "OLD001", event_bingo_bridge_key: "legacy-secret",
    event_bingo_user_id: "999", event_bingo_user_name: "Untrusted" },
} as never;
const result = { ok: true, message: "ok", user_id: 11, login_id: "SERVER",
  user_name: null, user_email: "server@example.com", account_id: 42, is_new_user: false };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getSession.mockResolvedValue({ data: { session: { user, access_token: "token" } } });
  mocks.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: mocks.unsubscribe } } });
  mocks.link.mockResolvedValue(result);
});

describe("Google participant linking", () => {
  it("sends paired legacy proof and uses only the server identity", async () => {
    const linked = await ensureBingoGoogleBridge(user, "event-a");
    expect(mocks.link).toHaveBeenCalledWith("token", {
      event_slug: "event-a", legacy_login_id: "OLD001", legacy_password: "legacy-secret",
    });
    expect(linked.authSession).toEqual({ userId: "11", loginId: "SERVER", userName: "",
      userEmail: "server@example.com", accountId: 42, googleUserId: "google-a" });
    expect(linked.isNewUser).toBe(false);
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it.each([{}, { event_bingo_login_id: "OLD001" }, { event_bingo_bridge_key: "secret" }])(
    "omits incomplete legacy proof: %j", async (metadata) => {
      mocks.link.mockResolvedValue({ ...result, is_new_user: true });
      const linked = await ensureBingoGoogleBridge({ ...user as object, user_metadata: metadata } as never);
      expect(mocks.link).toHaveBeenCalledWith("token", {});
      expect(linked.isNewUser).toBe(true);
    });

  it.each([false, true])("does not fall back on legacy failure (HTTP error: %s)", async (httpError) => {
    if (httpError) mocks.link.mockRejectedValue(new Error("proof rejected"));
    else mocks.link.mockResolvedValue({ ok: false, message: "proof rejected" });
    await expect(ensureBingoGoogleBridge(user)).rejects.toThrow("proof rejected");
    expect(mocks.link).toHaveBeenCalledTimes(1);
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("rejects a signed-out or different session before sending proof", async () => {
    mocks.getSession.mockResolvedValue({ data: { session: null } });
    await expect(ensureBingoGoogleBridge(user)).rejects.toThrow();
    expect(mocks.link).not.toHaveBeenCalled();
  });

  it("discards an in-flight response after account change", async () => {
    mocks.link.mockImplementation(async () => {
      mocks.onAuthStateChange.mock.calls[0][0]("SIGNED_IN", { user: { id: "google-b" } });
      return result;
    });
    await expect(ensureBingoGoogleBridge(user)).rejects.toThrow();
    expect(mocks.set).not.toHaveBeenCalled();
    expect(mocks.unsubscribe).toHaveBeenCalled();
  });

});

describe("Google profile name for a new event", () => {
  const profileName = async (overrides: object) => {
    const profileUser = { ...user as object, user_metadata: {}, ...overrides } as never;
    mocks.getSession.mockResolvedValue({ data: { session: { user: profileUser, access_token: "token" } } });
    return (await ensureBingoGoogleBridge(profileUser, "event-a")).googleProfile.displayName;
  };

  it.each([
    ["full_name", { user_metadata: { full_name: " 김구글 ", name: "다른 이름" } }, "김구글"],
    ["name", { user_metadata: { name: "Google Name" } }, "Google Name"],
    ["identity full_name", { identities: [{ identity_data: { full_name: "신원 이름" } }] }, "신원 이름"],
  ])("reads the %s field", async (_field, overrides, expected) => {
    expect(await profileName(overrides)).toBe(expected);
  });

  it.each([
    ["no name fields", {}],
    ["blank name fields", { user_metadata: { full_name: "  ", name: "" } }],
    ["only an event name saved earlier", { user_metadata: { event_bingo_user_name: "예전 행사 이름" } }],
  ])("is empty with %s instead of the email", async (_case, overrides) => {
    expect(await profileName(overrides)).toBe("");
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });
});


describe("bridge initialization deduplication", () => {
  it("shares one pending request for the same identity and event", async () => {
    const first = ensureBingoGoogleBridge(user, "event-a");
    const second = ensureBingoGoogleBridge(user, "event-a");
    expect(second).toBe(first);
    await Promise.all([first, second]);
    expect(mocks.link).toHaveBeenCalledTimes(1);
    await ensureBingoGoogleBridge(user, "event-a");
    expect(mocks.link).toHaveBeenCalledTimes(2);
  });

  it("keeps different event requests separate", async () => {
    await Promise.all([
      ensureBingoGoogleBridge(user, "event-a"),
      ensureBingoGoogleBridge(user, "event-b"),
    ]);
    expect(mocks.link).toHaveBeenCalledTimes(2);
  });
});
