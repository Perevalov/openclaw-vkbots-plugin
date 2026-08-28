import { createPatchedAccountSetupAdapter, DEFAULT_ACCOUNT_ID } from "openclaw/plugin-sdk/setup";
import { defineChannelSetupContract } from "openclaw/plugin-sdk/channel-setup";

const adapter = createPatchedAccountSetupAdapter<{
  name?: string;
  token?: string;
  tokenFile?: string;
  useEnv?: boolean;
}>({
  channelKey: "vk",
  validateInput: ({ accountId, input }) => {
    if (input.useEnv && accountId !== DEFAULT_ACCOUNT_ID) {
      return "VK_GROUP_TOKEN can only be used for the default account.";
    }
    if (!input.useEnv && !input.token && !input.tokenFile) {
      return "VK requires token or --token-file (or --use-env).";
    }
    return null;
  },
  buildPatch: (input) =>
    input.useEnv
      ? {}
      : input.tokenFile
        ? { tokenFile: input.tokenFile }
        : input.token
          ? { botToken: input.token }
          : {},
});

export const vkSetupContract = defineChannelSetupContract({
  fields: {
    token: {
      kind: "string",
      sensitive: true,
      cli: { flags: "--token <token>", description: "VK group token" },
    },
    tokenFile: {
      kind: "string",
      sensitive: true,
      cli: { flags: "--token-file <path>", description: "VK group token file" },
    },
    useEnv: {
      kind: "boolean",
      cli: { flags: "--use-env", description: "Use VK_GROUP_TOKEN for the default account" },
    },
  },
  adapter,
});
