# Contributing

Thanks for helping out. Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Setup

Node version is in `.nvmrc`.

```sh
npm ci
npm run dev
```

Before opening a PR, run `npm run check` (typecheck, tests, build). CI runs the same.

## Pull requests

- Branch from `main`, open a PR into `main`. Direct pushes to `main` are blocked.
- The PR title must be a conventional commit: `type(scope): summary`, scope optional.
  Allowed types: `feat`, `fix`, `docs`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`.
  Add `!` before the colon for breaking changes.
- PRs are squash-merged; the PR title becomes the commit message, so keep it accurate.
- For UI changes, include mobile and desktop screenshots.
- Do not commit fonts outside `public/fonts/`, large files (over 5 MB), or `.blend` files.

## Releases

Release notes are drafted automatically from merged PR titles: `feat` bumps the minor version,
`fix` and `chore`-type changes bump the patch version. A maintainer reviews the draft release
and publishes it once the live site has been checked.

## Security

See [SECURITY.md](SECURITY.md).
