import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PluginRuntime } from "openclaw/plugin-sdk/core";
import { dispatchInboundDirectDmWithRuntime } from "openclaw/plugin-sdk/channel-inbound";
import { getVkGroupsById, getVkLongPollServer, pollVkLongPoll } from "./api.js";
import { monitorVkProvider } from "./monitor.js";
import { sendVkText } from "./send.js";
import type { VkAccountConfig } from "./types.js";

vi.mock("./api.js", () => ({
  getVkGroupsById: vi.fn(),
  getVkLongPollServer: vi.fn(),
  pollVkLongPoll: vi.fn(),
}));
vi.mock("./send.js", () => ({ sendVkText: vi.fn() }));
vi.mock("openclaw/plugin-sdk/channel-inbound", () => ({
  dispatchInboundDirectDmWithRuntime: vi.fn(),
}));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getVkGroupsById).mockResolvedValue([{ id: 1 }]);
  vi.mocked(getVkLongPollServer).mockResolvedValue({ server: "https://example.test", key: "test", ts: "1" });
  vi.mocked(sendVkText).mockResolvedValue({ messageId: "42" });
});

describe("VK ingress", () => {
  it.each([
    { policy: "allowlist", allowFrom: [" vk:12345 "], stored: [], outcome: "allow", command: true },
    { policy: "allowlist", allowFrom: [" vk:* "], stored: [], outcome: "allow", command: true },
    { policy: "allowlist", allowFrom: [], stored: ["12345"], outcome: "block", command: false },
    { policy: "pairing", allowFrom: [], stored: ["12345"], outcome: "allow", command: true },
    { policy: "pairing", allowFrom: [], stored: [], outcome: "pairing", command: false },
    { policy: "open", allowFrom: [], stored: [], outcome: "block", command: false },
    { policy: "open", allowFrom: ["*"], stored: [], outcome: "allow", command: true },
    { policy: "open", allowFrom: ["999"], stored: ["12345"], outcome: "block", command: false },
    { policy: "disabled", allowFrom: ["12345"], stored: ["12345"], outcome: "block", command: false },
  ] as const)("preserves $policy access with $allowFrom and paired users $stored", async ({ policy, allowFrom, stored, outcome, command }) => {
    const abort = new AbortController();
    vi.mocked(pollVkLongPoll).mockImplementationOnce(async () => {
      abort.abort();
      return { ts: "2", updates: [{ type: "message_new", object: { message: {
        id: 1, from_id: 12345, peer_id: 12345, text: "/status",
      } } }] };
    });
    const readAllowFromStore = vi.fn(async () => [...stored]);
    const upsertPairingRequest = vi.fn(async () => ({ code: "TESTCODE", created: true }));
    const runtime = { channel: {
      commands: { shouldComputeCommandAuthorized: () => true },
      pairing: { readAllowFromStore, upsertPairingRequest },
    } } as unknown as PluginRuntime;
    const config: VkAccountConfig = { dmPolicy: policy, allowFrom: [...allowFrom] };

    await monitorVkProvider({
      token: "test-token",
      account: { accountId: "team", enabled: true, token: "test-token", tokenSource: "config", config },
      config: {}, runtime, abortSignal: abort.signal, statusSink: vi.fn(),
    });

    expect(dispatchInboundDirectDmWithRuntime).toHaveBeenCalledTimes(outcome === "allow" ? 1 : 0);
    if (outcome === "allow") {
      expect(dispatchInboundDirectDmWithRuntime).toHaveBeenCalledWith(expect.objectContaining({
        accountId: "team", senderId: "12345", commandAuthorized: command,
      }));
    }
    expect(upsertPairingRequest).toHaveBeenCalledTimes(outcome === "pairing" ? 1 : 0);
    expect(sendVkText).toHaveBeenCalledTimes(outcome === "pairing" ? 1 : 0);
    if (policy === "pairing") {
      expect(readAllowFromStore).toHaveBeenCalledWith({ channel: "vk", accountId: "team" });
    } else if (policy === "allowlist" || policy === "open") {
      expect(readAllowFromStore).not.toHaveBeenCalled();
    }
  });
});
