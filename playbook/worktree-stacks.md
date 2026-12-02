# A full stack per git worktree

Parallel agents need parallel checkouts, and each checkout needs its own
running app. Otherwise two agents test against the same database and get
confusing results.

The pattern:

- **Shared infra, run once:** one Postgres, one S3 mock, one mail catcher,
  one reverse proxy.
- **Per worktree:** its own app containers, its own database (`app_<name>`)
  on the shared Postgres, and its own domain (`https://<name>.localhost`)
  routed by the proxy.
- **Opt-in per checkout.** A plain `docker compose up` and CI stay unchanged.
  A script (`scripts/stack.sh init|up|down`) writes the checkout's root `.env`
  with its name, so compose project names never collide.
- **Local HTTPS** with `mkcert` and a wildcard `*.localhost` certificate, so
  cookies and OAuth redirects behave like production.
- **`.worktreeinclude`** copies gitignored env files into each new worktree.
  Never copy the root `.env`, because it names the checkout's own stack.
- **Test slots.** Give each parallel test run its own database and Redis
  database number, so verification agents don't collide.

The payoff: a review or verify agent can boot the exact PR head in a worktree
and reproduce a bug without touching your main checkout.
