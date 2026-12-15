# Connecting an AI assistant (MCP)

Peckless is an MCP server. Connect it to Claude or another assistant and ask
about your typing in plain words: "which keys hold me back?", "am I getting
faster?", "plan my practice for this week".

## Connect

Add a custom connector in your assistant with this address:

```text
https://peckless.vercel.app/api/mcp
```

The assistant sends you to Peckless. Sign in if you need to, read what it
asks for, and choose **Allow read access** or **Do not allow**.

Connected assistants are listed in the account panel under **AI
assistants**, each with a **Disconnect** button.

## Tools

All four are read only. None of them can type, change settings or delete
anything.

| Tool               | Answers                                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------ |
| `get_overview`     | Runs by mode, time typing, Flow best and recent median, accuracy, target, the Learn course                   |
| `get_weak_spots`   | Keys and pairs worth practicing, worst first, and whether the reason is errors or speed                      |
| `get_key_speeds`   | Every letter's speed, error rate, amount of evidence, and sessions to target                                 |
| `get_habits`       | The typing model's habits, the learning curve, stamina, slips by kind, and whether each one clears the noise |
| `get_pair_timings` | Every letter pair's timing and error rate                                                                    |
| `get_recent_runs`  | Finished runs, newest first, optionally one mode, up to 200                                                  |

Every number is computed by the same code the app uses, from the data the
app already keeps. The rules are in [learning.md](learning.md).

## How access works

- **OAuth 2.1 with PKCE**, served by Better Auth's MCP plugin from the same
  function as the rest of the API. Discovery follows RFC 9728 and RFC 8414:
  `/.well-known/oauth-protected-resource/api/mcp` points to the issuer
  `/api/auth`.
- **Clients identify themselves** with a Client ID Metadata Document, or by
  registering (RFC 7591) when they do not publish one. Registering gives a
  client nothing: only the typist's approval does.
- **Tokens are bound to this server.** Access tokens are signed JWTs whose
  audience is `/api/mcp`, valid for 15 minutes. The MCP endpoint checks the
  signature, issuer, audience and expiry on every request, and serves only
  the user named in the token.
- **Disconnecting** removes the approval and every refresh token, so the
  assistant can not renew. A token it already holds runs out within 15
  minutes.
- **Least privilege underneath.** The MCP tools run through the same
  restricted database role as the app (see
  [accounts and sync](accounts_and_sync.md)).

## Tested

`e2e/mcp.spec.ts` runs the whole flow in Chromium on every pull request,
and in Firefox and WebKit too after each merge: discovery, registration,
the consent page, the code exchange with PKCE, `tools/list`, a `tools/call`
that returns the typist's own numbers, a `subscriptions/listen` that is
answered at once, refusing, and disconnecting.
