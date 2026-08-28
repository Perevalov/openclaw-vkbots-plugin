import type { OpenClawConfig } from "openclaw/plugin-sdk/core";
import type { OutboundDeliveryResult } from "openclaw/plugin-sdk/channel-send-result";
import { resolveVkAccount } from "./accounts.js";
import { sendVkMessage } from "./api.js";

export type VkSendOptions = {
  token?: string;
  accountId?: string;
  cfg?: OpenClawConfig;
};

export type VkSendResult = Omit<OutboundDeliveryResult, "channel">;

function resolveSendToken(options: VkSendOptions): string {
  if (options.token) {
    return options.token;
  }
  if (options.cfg) {
    return resolveVkAccount({
      cfg: options.cfg,
      accountId: options.accountId,
    }).token;
  }
  return "";
}

export async function sendVkText(
  peerId: string | number,
  text: string,
  options: VkSendOptions = {},
): Promise<VkSendResult> {
  const token = resolveSendToken(options);
  if (!token) {
    throw new Error("No VK group token configured");
  }
  const resolvedPeerId = Number(peerId);
  if (!Number.isFinite(resolvedPeerId) || resolvedPeerId <= 0) {
    throw new Error("Invalid VK peer id");
  }
  const result = await sendVkMessage({ token, peerId: resolvedPeerId, text });
  return {
    messageId: result.messageId,
  };
}
