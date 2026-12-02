import { passkeyClient } from "@better-auth/passkey/client";
import { createAuthClient } from "better-auth/client";

/** Loaded only when someone opens the account panel, never on first paint. */
export const authClient = createAuthClient({ plugins: [passkeyClient()] });
