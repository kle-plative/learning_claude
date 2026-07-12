 ▐▛███▜▌   Claude Code v2.1.207
▝▜█████▛▘  Sonnet 5 · Claude Team
  ▘▘ ▝▝    ~/Documents/uigen

 ▎ Extended: Fable 5 is included in your weekly limit
 ▎ Through July 12, you can use up to 50% of your weekly usage limit on Fable 5. If you hit your limit, you can continue on Fable 5 with usage credits. Fable 5 draws down usage faster than Opus 4.8. Run /model and select Fable to use it. Learn more

❯ how doew the auth system work @src/components/auth/                           
  ⎿  Listed directory src/components/auth/

  Read 3 files (ctrl+o to expand)

❯ retry                                                                         

  Searched for 2 patterns, read 3 files, ran 1 shell command (ctrl+o to expand)

⏺ Now I have the full picture. Here's how it works:

  Components (src/components/auth/)
  - AuthDialog.tsx — a modal shell that toggles between sign-in/sign-up mode and
  renders the matching form. Closes itself via onOpenChange(false) on success.
  - SignInForm.tsx / SignUpForm.tsx — plain controlled forms (email/password,
  plus confirm-password for sign-up). They call useAuth().signIn / signUp, show
  a validation/error message inline, and call onSuccess when the result is
  successful. No client-side auth logic lives here; they're just UI wired to the
  hook.

  Hook (src/hooks/use-auth.ts)
  Calls the server actions signIn/signUp from src/actions/index.ts, then on
  success runs handlePostSignIn:
  1. Checks sessionStorage (via anon-work-tracker.ts) for anonymous
  chat/file-system work.
  2. If found, creates a real Project from it, clears the anon data, and routes
  to that project.
  3. Otherwise routes to the user's most recent project, or creates a new blank
  one if they have none.

  This is the bridge between UIGen's anonymous-first UX and authenticated
  persistence: an unauthenticated user can generate a component, then signing up
  "claims" that work into a saved project.

  Server actions (src/actions/index.ts, "use server")
  - signUp: validates input, checks for existing email, hashes password with
  bcrypt, creates the User row, calls createSession.
  - signIn: looks up user by email, verifies password with bcrypt.compare, calls
  createSession.
  - signOut: deletes the session cookie and redirects to /.
  - getUser: reads the session and returns the current user (or null).

  Session mechanics (src/lib/auth.ts)
  JWT-based, signed with jose (JWT_SECRET env var, falls back to a dev secret),
  stored in an httpOnly auth-token cookie, 7-day expiry.
  createSession/getSession/deleteSession are for server components/actions (use
  next/headers cookies); verifySession is the middleware-safe variant that reads
  the cookie off a NextRequest.

  Per CLAUDE.md, src/middleware.ts only gates /api/projects and /api/filesystem
  on this session, so the core chat/generation flow works fully anonymously, and
  auth exists mainly to persist and resume projects across sessions.

✻ Cogitated for 1m 42s