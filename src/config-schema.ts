import {
  AllowFromListSchema,
  buildJsonChannelConfigSchema,
  DmPolicySchema,
} from "openclaw/plugin-sdk/channel-config-schema";
import { z } from "zod";
import { buildSecretInputSchema } from "./secret-input.js";

const vkAccountSchema = z.object({
  name: z.string().optional(),
  enabled: z.boolean().optional(),
  botToken: buildSecretInputSchema().optional(),
  tokenFile: z.string().optional(),
  dmPolicy: DmPolicySchema.optional(),
  allowFrom: AllowFromListSchema,
  responsePrefix: z.string().optional(),
});

const vkConfigSchema = vkAccountSchema.extend({
  accounts: z.object({}).catchall(vkAccountSchema).optional(),
  defaultAccount: z.string().optional(),
});

// Keep Zod objects plugin-owned; the published SDK embeds its own Zod types.
export const VkConfigSchema: ReturnType<typeof buildJsonChannelConfigSchema> = buildJsonChannelConfigSchema(
  vkConfigSchema.toJSONSchema({ target: "draft-07", unrepresentable: "any" }),
  {
    runtime: {
      safeParse(value) {
        const result = vkConfigSchema.safeParse(value);
        return result.success ? result : {
          success: false,
          issues: result.error.issues.map((issue) => ({
            ...issue,
            path: issue.path.filter((part): part is string | number => typeof part !== "symbol"),
          })),
        };
      },
    },
  },
);
