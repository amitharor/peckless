# Security

Peckless stores practice data and sign in records, and lets AI assistants
read a typist's practice through OAuth. Please report anything that could
expose either privately, through GitHub's
[private vulnerability reporting](https://github.com/amitharor/peckless/security/advisories/new),
not in a public issue.

A report is most useful with the steps to reproduce it and what an attacker
would gain. Expect a first reply within a week.

## How the data is protected

- The API reaches Postgres through a role that can only read and write rows
  (`db/0004_app_role.sql`); it can't change the schema.
- Raw keystrokes never leave the browser. Runs are saved as summaries.
- Assistants get read only access, one approval at a time, and can be
  disconnected from Account.
- Secrets live in the host's environment, never in the repository.
  `.env.example` lists the names.
