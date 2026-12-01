import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { syncTestModeFromUrl } from "./testMode";

beforeEach(() => {
  vi.stubEnv("VITE_TEST_MODE", "false");
  vi.stubEnv("VITE_ALLOW_PUBLIC_TEST_MODE", "false");
  const store = new Map<string, string>();
  vi.stubGlobal("window", {
    location: { search: "" },
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("ignores URL activation and clears a previously enabled session by default", () => {
  window.sessionStorage.setItem("bingo.testMode", "true");
  expect(syncTestModeFromUrl("?testMode=1")).toBe(false);
  expect(window.sessionStorage.getItem("bingo.testMode")).toBeNull();
});

it("allows preview opt-in, persistence, and explicit URL deactivation", () => {
  vi.stubEnv("VITE_ALLOW_PUBLIC_TEST_MODE", "true");
  expect(syncTestModeFromUrl("?testMode=1")).toBe(true);
  expect(syncTestModeFromUrl("")).toBe(true);
  expect(syncTestModeFromUrl("?testMode=0")).toBe(false);
  expect(syncTestModeFromUrl("")).toBe(false);
});

it("preserves the explicitly configured environment test mode", () => {
  vi.stubEnv("VITE_TEST_MODE", "true");
  expect(syncTestModeFromUrl("?testMode=0")).toBe(true);
});
