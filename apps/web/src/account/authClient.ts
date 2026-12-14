import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import { passkeyClient } from "@better-auth/passkey/client";
import { createAuthClient } from "better-auth/client";

/**
 * Loaded only when someone opens the account panel or the connect page,
 * never on first paint. The OAuth plugin carries a pending assistant
 * connection through sign in, so it resumes once the typist is in.
 */
export const authClient = createAuthClient({
  plugins: [passkeyClient(), oauthProviderClient()],
});
