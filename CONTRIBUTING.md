# Contributing

Every member is questioned on their own code, so authorship must be clear in
the git history.

## Branches

- Active branches: `minh`, `hao`.
- `main` holds only reviewed, merged work. Never commit directly to `main`.

```bash
git checkout main && git pull
git checkout minh               # or: hao
git merge main                  # bring in teammates' merged work
```

## What you may commit

- Commit **only your own files** or agreed integration changes. The owner of
  every file is written in its header (`Owner: <handle>`), README flow table, or
  Node-RED tab label.
- Shared files (`main.cpp`, `pins.h`, `topics.h`, `docs/topics.md`,
  `README.md`, `docker-compose.yml`, `nodered/flows.json`) change only through a
  pull request reviewed by both active members.
- Never commit secrets: `firmware/include/secrets.h` and
  `nodered/.env` (`SUPABASE_SERVICE_ROLE_KEY`) are gitignored.
- Adding a dependency (Node-RED palette package or PlatformIO library) needs team
  agreement first (`@flowfuse/node-red-dashboard` and `bcryptjs` are approved).

## Merging to main

1. Push your branch: `git push -u origin minh`.
2. Open a pull request `minh → main`.
3. The other active member reviews it.
4. Merge, then both members sync `git merge main` into their own branch.

## Commit messages

Use Conventional Commits with a short scope, e.g.
`feat(dht): publish readings every 5s`, `fix(timer): validate minutes`,
`docs(topics): align Dashboard 2.0 contracts`.
