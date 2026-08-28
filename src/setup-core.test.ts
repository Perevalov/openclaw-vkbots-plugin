import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { vkSetupContract } from "./setup-core.js";

describe("VK channel-owned setup", () => {
  it("publishes the same CLI fields before and after loading the runtime", () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    expect(pkg.openclaw.channel.setup).toEqual(vkSetupContract.metadata);
  });

  it.each([
    { token: "group-token" },
    { tokenFile: "/tokens/vk" },
    { useEnv: true },
  ])("accepts the existing credential input %j", (input) => {
    expect(vkSetupContract.parseInput(input)).toEqual({ ok: true, value: input });
    expect(vkSetupContract.validateInput?.({ cfg: {}, accountId: "default", input })).toBeNull();
  });

  it.each([{ token: 42 }, { tokenFile: false }, { useEnv: "yes" }])(
    "rejects invalid typed input %j",
    (input) => expect(vkSetupContract.parseInput(input).ok).toBe(false),
  );

  it("requires credentials and restricts environment auth to the default account", () => {
    expect(vkSetupContract.validateInput?.({ cfg: {}, accountId: "default", input: {} }))
      .toBe("VK requires token or --token-file (or --use-env).");
    expect(vkSetupContract.validateInput?.({ cfg: {}, accountId: "team", input: { useEnv: true } }))
      .toBe("VK_GROUP_TOKEN can only be used for the default account.");
  });

  it("preserves token-file precedence without overwriting unrelated channel settings", () => {
    const cfg = vkSetupContract.applyAccountConfig({
      cfg: { channels: { vk: { allowFrom: ["12345"], botToken: "existing" } } },
      accountId: "default",
      input: { token: "new-token", tokenFile: "/tokens/vk" },
    });
    expect(cfg.channels?.vk).toMatchObject({
      enabled: true, allowFrom: ["12345"], botToken: "existing", tokenFile: "/tokens/vk",
    });
  });

  it("keeps named-account credentials scoped to that account", () => {
    const cfg = vkSetupContract.applyAccountConfig({
      cfg: { channels: { vk: { accounts: { other: { botToken: "other-token" } } } } },
      accountId: "team",
      input: { token: "team-token" },
    });
    expect(cfg.channels?.vk).toMatchObject({
      enabled: true,
      accounts: {
        other: { botToken: "other-token" },
        team: { enabled: true, botToken: "team-token" },
      },
    });
  });

  it("enables environment auth without clearing existing credentials", () => {
    const cfg = vkSetupContract.applyAccountConfig({
      cfg: { channels: { vk: { enabled: false, botToken: "existing" } } },
      accountId: "default",
      input: { useEnv: true },
    });
    expect(cfg.channels?.vk).toMatchObject({ enabled: true, botToken: "existing" });
  });
});
