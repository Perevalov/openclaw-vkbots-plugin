import { afterEach, describe, expect, it, vi } from "vitest";
import type { OpenClawConfig } from "openclaw/plugin-sdk/core";
import { vkPlugin } from "./channel.js";
import { notifyVkPairingApproval } from "./channel.runtime.js";

afterEach(() => vi.unstubAllGlobals());

function requireResolveDmPolicy() {
  const resolveDmPolicy = vkPlugin.security?.resolveDmPolicy;
  if (!resolveDmPolicy) {
    throw new Error("vk security.resolveDmPolicy missing");
  }
  return resolveDmPolicy;
}

describe("vkPlugin", () => {
  it("has expected metadata", () => {
    expect(vkPlugin.id).toBe("vk");
    expect(vkPlugin.meta.id).toBe("vk");
    expect(vkPlugin.meta.label).toBe("VK");
    expect(vkPlugin.meta.docsPath).toBe("/plugins/community");
  });

  it("preserves account configuration and strips unknown keys at both levels", () => {
    const secret = { source: "env", provider: "default", id: "VK_TOKEN" };
    expect(vkPlugin.configSchema!.runtime!.safeParse({
      defaultAccount: "team", botToken: secret, unknown: "discard",
      accounts: { team: { tokenFile: "/tmp/vk-token", dmPolicy: "pairing", unknown: "discard" } },
    })).toEqual({ success: true, data: {
      defaultAccount: "team", botToken: secret,
      accounts: { team: { tokenFile: "/tmp/vk-token", dmPolicy: "pairing" } },
    } });
  });

  it.each([
    [{ accounts: { team: { dmPolicy: "invalid" } } }, ["accounts", "team", "dmPolicy"]],
    [{ botToken: { source: "env", provider: "default" } }, ["botToken"]],
  ])("rejects invalid account or secret configuration", (value, path) => {
    expect(vkPlugin.configSchema!.runtime!.safeParse(value)).toEqual({
      success: false,
      issues: expect.arrayContaining([expect.objectContaining({ path })]),
    });
  });

  it("normalizes vk-prefixed targets", () => {
    expect(vkPlugin.messaging?.normalizeTarget?.("  vk:12345  ")).toBe("12345");
    expect(vkPlugin.pairing?.normalizeAllowEntry?.("  vk:67890  ")).toBe("67890");
  });

  it("recognizes numeric targets", () => {
    const looksLikeId = vkPlugin.messaging?.targetResolver?.looksLikeId;
    if (!looksLikeId) {
      throw new Error("vk messaging.targetResolver.looksLikeId missing");
    }
    expect(looksLikeId("12345")).toBe(true);
    expect(looksLikeId("group:2000000001")).toBe(true);
    expect(looksLikeId("hello")).toBe(false);
  });

  it("describes dm policy normalization", () => {
    const cfg = {
      channels: {
        vk: {
          dmPolicy: "allowlist",
          allowFrom: ["  vk:12345  "],
          botToken: "vk-token",
        },
      },
    } as unknown as OpenClawConfig;
    const resolveDmPolicy = requireResolveDmPolicy();
    const account = vkPlugin.config.resolveAccount(cfg, "default");
    const result = resolveDmPolicy({ cfg, account });
    if (!result) {
      throw new Error("vk resolveDmPolicy returned null");
    }
    expect(result.policy).toBe("allowlist");
    expect(result.normalizeEntry?.("  vk:12345  ")).toBe("12345");
  });

  it("builds direct session routes for numeric ids", () => {
    const route = vkPlugin.messaging?.resolveOutboundSessionRoute?.({
      cfg: {} as OpenClawConfig,
      agentId: "main",
      accountId: "default",
      target: "12345",
    });
    expect(route).toEqual(
      expect.objectContaining({
        chatType: "direct",
        to: "vk:12345",
      }),
    );
  });

  it("returns the VK message id through the outbound delivery contract", async () => {
    const fetch = vi.fn(async (_input: RequestInfo | URL) => Response.json({ response: 42 }));
    vi.stubGlobal("fetch", fetch);

    const result = await vkPlugin.outbound!.sendText!({
      cfg: { channels: { vk: { botToken: "test-token" } } },
      to: "12345",
      text: "hello",
    });

    expect(result).toEqual({ channel: "vk", messageId: "42" });
    const url = new URL(String(fetch.mock.calls[0]?.[0]));
    expect(url.searchParams.get("peer_id")).toBe("12345");
    expect(url.searchParams.get("message")).toBe("hello");
  });

  it.each(["outbound", "pairing"])("propagates a rejected %s send", async (surface) => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      error: { error_code: 901, error_msg: "Cannot send messages to this user" },
    })));
    const cfg = { channels: { vk: { botToken: "test-token" } } };
    const send = surface === "outbound"
      ? vkPlugin.outbound!.sendText!({ cfg, to: "12345", text: "hello" })
      : notifyVkPairingApproval({ cfg, id: "12345" });

    await expect(send).rejects.toThrow("VK API error 901");
  });
});
