import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { pool } from "./db.js";

/**
 * Sign in for Peckless.
 *
 * An account is created with Google or GitHub, which also recovers it. A
 * passkey is then the everyday way in. A passkey belongs to one domain, so
 * the social providers are what keep an account reachable if the site ever
 * moves. Each provider is switched on only when its keys are configured.
 */
export const baseURL = process.env.BETTER_AUTH_URL ?? "http://localhost:4173";

const social = (id: string, secret: string) => {
  const clientId = process.env[id];
  const clientSecret = process.env[secret];
  return clientId && clientSecret ? { clientId, clientSecret } : undefined;
};
const google = social("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET");
const github = social("GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET");

/** Which ways of creating an account are available on this deployment. */
export const providers = {
  google: google !== undefined,
  github: github !== undefined,
};

export const auth = betterAuth({
  baseURL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: pool,
  socialProviders: {
    ...(google ? { google } : {}),
    ...(github ? { github } : {}),
  },
  account: {
    accountLinking: { enabled: true, trustedProviders: ["google", "github"] },
  },
  user: { deleteUser: { enabled: true } },
  // Passwords exist only for automated tests on a developer machine.
  emailAndPassword: { enabled: process.env.PECKLESS_TEST_AUTH === "1" },
  plugins: [passkey({ rpID: new URL(baseURL).hostname, rpName: "Peckless" })],
});
