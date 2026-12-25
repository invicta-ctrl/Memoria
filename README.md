# Memoria

Memoria is built in two stages: the launcher first, then the brain. See the [roadmap](docs/ROADMAP.md) and the [current state](docs/CURRENT.md).

## Working on it

[AGENTS.md](AGENTS.md) has the workflow for people and agents. After cloning, turn on the local hook once:

```sh
git config core.hooksPath .githooks
```

Run the same checks as CI (Node version in `.node-version`, nothing to install):

```sh
node --test scripts/*.test.mjs
node scripts/check-repo.mjs
```

## License

[Apache 2.0](LICENSE)
