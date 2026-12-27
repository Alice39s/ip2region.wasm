# Release checklist

The [source](https://github.com/Alice39s/ip2region.wasm) is available under [Apache-2.0](./LICENSE). The development package uses `private: true` and a failing `prepublishOnly` script to prevent accidental publication. Build and test a candidate on a designated remote Linux host. Publishing to npm requires separate approval.

## Prepare a candidate

1. Verify the upstream commit and data digests in [BENCHMARKS.md](./BENCHMARKS.md). Record the revision of this binding and the versions of Node.js, pnpm, Rust, Binaryen and the browser engines.
2. On a designated test host follow the [build instructions](./README.md#build-and-verify) in a clean checkout. Run the full dataset, legacy, browser, workerd, documentation, accessibility and example checks. Repeat the comparison on both machines whenever the loader, kernel or query path changes.
3. Run `pnpm run version:preview` in a Git checkout. The script calls bumpp for a proposed development version and checks that `package.json` and `pnpm-lock.yaml` stay unchanged. Version writes, signed commits, tags and pushes are separate decisions.
4. Review the tarball under `.scratch/consumer/`. Check the two READMEs, third-party notices, declarations, package exports, both Wasm binaries and executable chunks. Verify that the installed package bytes match the build. Record the SHA-512 integrity value and retain the candidate in private storage. Run `pnpm run test:reports` with the pinned toolchain after the five bundler checks. It compares the exact candidate and workload files with the recorded measurements.
5. Inspect `website/out/` separately. Verify both languages, Markdown, search, fixture links, local file handling and the origins used by pages and workers. The site publishes four sample records on the home page. Check the attribution and distribution terms whenever these fixtures change.

## Check the development environment

Use pnpm 12.31.0 for the reference build. The package, documentation and benchmark tools share [one lockfile](./pnpm-lock.yaml). Review [allowBuilds](./pnpm-workspace.yaml) before changing a dependency with install scripts. Linux x64 uses platform packages for esbuild and workerd. The comparison tools skip installation hooks from two TypeScript packages. Build the native addon explicitly when collecting comparison results.

```sh
rustup target add wasm32-unknown-unknown wasm32-wasip1-threads
pnpm install --frozen-lockfile
pnpm --filter ip2region-wasm-comparison run build:addon
```

For an offline rebuild with a populated store, add `--offline` to the install command. Run `pnpm run check` before the browser, workerd, examples and bundler tests. Those tests load the archive installed by `test:package`.

Before the first tag, bumpp 12.3.0 calls `git describe --tags --abbrev=0` while reading recent commits. Git prints `No names found` on a tagless branch. Check that `pnpm run version:preview` exits successfully, reports the proposed version and leaves the manifest and lockfile unchanged. Check any other Git diagnostic separately.

## Test package managers

Run `pnpm run test:package` first to verify the installed pnpm consumer. With [npm](https://docs.npmjs.com/cli/v11/commands/npm-install/), [Yarn](https://yarnpkg.com/cli/node) and [Bun](https://bun.com/docs/pm/cli/install) available on `PATH`, run the same candidate through each installer on the test host.

```sh
node tests/installers.mjs
```

The [installer test](./tests/installers.mjs) copies the archive into three separate projects under `.scratch/`. Each uses a local file dependency, offline installation and disabled lifecycle scripts. The test checks for the Wasm asset or the two Plug’n’Play loaders before running `runtime.mjs`, `threads.mjs` and `shared-workers.mjs` in each project. The last script attaches four workers to two shared databases and checks the owner's reader after concurrent memory growth. The Bun installation runs all three scripts under Node.js and Bun.

Record the package manager and Node.js versions for each run. Yarn 4.19.0 reports `YN0092` for its experimental Plug’n’Play ESM loader. Verify that `yarn node` resolves `ip2region.wasm/kernel.wasm` from the Yarn ZIP cache.

## Portability checks

The reference build uses [Cargo path remapping](https://doc.rust-lang.org/cargo/reference/profiles.html#trim-paths) in the release profile. Keep `trim-paths = "object"` and compare every file in `dist/` with a second checkout. The tsdown configuration rejects local checkout, home and Cargo cache paths in either kernel. The ordinary kernel has no imports. The shared kernel imports only `env.memory`. The build fails on any other host dependency.

Run `pnpm run test:browser` and `pnpm run test:examples --runtimes` with the installed package. The tests serve ordinary readers without cross-origin isolation and shared readers on isolated origins. Check the [worker deployment instructions](./website/content/docs/worker.en.mdx) against the intended site's headers before enabling shared readers.

Run `runtime.mjs` from the installed consumer with the two upstream fixtures. The test checks ESM and CommonJS, a precompiled module, synchronous and asynchronous file access, streams, network-order addresses and a nonzero-offset batch crossing two chunk boundaries. The host order of a JavaScript typed array can differ from the [little-endian Wasm memory layout](https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/JavaScript_interface/Memory).

For a Linux cross-check, [QEMU user mode](https://www.qemu.org/docs/master/user/main.html) 10.0.13 ran [Node.js 24.24.0](https://nodejs.org/dist/v24.24.0/) builds for arm64, ppc64le and s390x on an x64 host. Use a matching loader and shared libraries in the sysroot and verify each Node archive against its release checksum. For example, with `SYSROOT` set to the s390x root and `NODE` to its Node.js executable, run the following from the repository.

```sh
cd .scratch/consumer
qemu-s390x -L "$SYSROOT" "$NODE" runtime.mjs \
  "$IP2REGION_ROOT/data/fixtures/ip2region_v4.xdb" \
  "$IP2REGION_ROOT/data/fixtures/ip2region_v6.xdb"
```

Use `qemu-aarch64` or `qemu-ppc64le` with the corresponding sysroot and executable for the other two builds. Repeat with `threads.mjs` for two readers sharing a compiled module and `shared-workers.mjs` for four workers sharing one XDB per family with the parent. Only native test machines contribute timings.

The same installed tarball passed all three scripts on x64 using the Node.js 24.24.0 musl binary, the musl 1.2.6 loader and the Alpine 3.25 C++ runtime. This check covers the runtime libraries in isolation. A complete Alpine installation may have other package or operating system constraints.

## Deploy documentation

The [documentation site](https://ip2region-wasm.0x39.dev/) uses a static Next.js export. Netlify receives the built directory. Use the commit that recorded the measured code for the benchmark links. A shallow checkout may lack that history.

```sh
export BENCHMARK_COMMIT=$(git log -1 --format=%H -- bench/results/linux-x64-node26.json)
pnpm run docs:build
pnpm run docs:cards
pnpm run test:docs
pnpm run test:downloads
pnpm run test:a11y
```

`test:downloads` needs network access to `raw.githubusercontent.com`. It checks saved IPv4 and IPv6 files against the pinned checkout, then disconnects the browser and queries each database. The rest of the documentation checks use local files.

Generate the preview images with the Chromium version installed by Playwright. Review `website/out/` and deploy that directory with `netlify deploy --no-build --dir website/out --site ip2region-wasm --prod`. Check HTTPS, nested routes in both languages, canonical links, preview images, `/sitemap.xml`, `/llms.txt`, Markdown and `/api/search.json` on the production domain.

## Review a release

- Review the complete Git history, including commit and tag signatures, author identities, public-key identities, URLs, issue references and generated metadata. Recheck that database files, local reports, credentials and environment files remain outside history.
- Check the license, document third-party and data permissions, review the API and compatibility table, and confirm the exact package name. A registry lookup does not reserve a name.
- Review each proposed release commit and tag under UTC. Verify the current GitHub noreply identity for author, committer and tagger, the registered OpenPGP signing key and the signature on each object. Stop on a mismatch.
- After publication approval, update the package guard, package-content tests, installation examples and lockfile together. Keep auxiliary workspaces and the crate private. Repeat the full checks on the exact candidate.

## First registry entry

Check ownership of `ip2region.wasm` on npm immediately before the approved first publication. If the name is taken, pause and choose a new name with the owner. Update all imports, examples, declarations, tests and repository metadata together.

[Staged publishing](https://docs.npmjs.com/staged-publishing/) requires npm 11.15.0 or newer, Node.js 22.14.0 or newer, publish access and an account protected by two-factor authentication. Staging a new name creates a **public** `0.0.0-stage` placeholder. Treat that action as a public release decision. Keep review builds in private storage until then.

For a new name, the maintainer can stage the approved first candidate from an authorized release environment. Review the stage ID, version, tag, contents and integrity with `npm stage view` and `npm stage download`. Approve with 2FA only after verification. Record how this first version was authenticated. The trusted-publisher settings below require a package the maintainer can manage.

## Trusted publishing for later versions

Use [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) with GitHub Actions after the owner approves the runner and release process. npm requires GitHub-hosted runners for this provider. The current SSH-only testing arrangement does not authorize that change.

| Setting               | Proposed value                                                                            |
| --------------------- | ----------------------------------------------------------------------------------------- |
| GitHub owner          | `Alice39s`                                                                                |
| Repository            | `ip2region.wasm`                                                                          |
| Workflow filename     | `publish.yml` in npm, corresponding to `.github/workflows/publish.yml` in Git             |
| Protected environment | `npm` with required reviewers                                                             |
| Publisher permissions | Stage only. Reserve direct publication and tag changes for maintainers                    |
| Job permissions       | `contents: read` and `id-token: write` for the publishing job                             |
| npm authentication    | OIDC with short-lived credentials. Require 2FA and disallow traditional publishing tokens |

1. Review the workflow before configuring npm. Pin each action by full commit, protect its source ref and environment, and check that `repository.url` matches the publishing repository. Restrict the publishing job to an approved signed revision. Keep the OIDC capability out of jobs that execute pull-request code.
2. Create the publisher shortly before use. Match case and workflow filename exactly. Complete the first successful trusted publish within two days to bind the repository identity. Recreate an expired configuration.
3. Build from the reviewed revision with pinned toolchains. Compare the candidate files, Wasm digest and version with the approved artifacts. Stage with `npm stage publish` under OIDC. Download the staged artifact, review its contents and integrity, then require maintainer approval with 2FA.
4. Check the published version, dist-tag, integrity and provenance on npm. Automatic GitHub provenance requires trusted publishing from a public repository to a public package. Verify the actual attestation against the expected source revision and workflow before claiming provenance.
5. Install the registry tarball into clean ESM, CommonJS and browser consumers. Repeat the fixture queries and type checks. Save the version, registry integrity, signed Git tag and verification results with the release record.

If a candidate fails review, reject the stage. For a published defect, identify affected versions, coordinate deprecation or a dist-tag change with the maintainer, then issue a corrected version through the same review process.
