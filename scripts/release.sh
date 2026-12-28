#!/bin/sh
# One-command release: version bump -> validate -> commit/tag/push -> npm publish
# -> registry verification -> npmmirror sync. Exits non-zero the moment a step
# cannot be proven, so "ran" never reads as "published".
#
# Usage:
#   ./scripts/release.sh            # patch bump (1.0.1 -> 1.0.2)
#   ./scripts/release.sh minor      # minor bump
#   ./scripts/release.sh 1.2.0      # explicit version
#
# Credentials: the npm token lives only in ~/.dsh/.secrets/npm_token (mode 600).
# It is passed per invocation, never written into ~/.npmrc.
#
# Why --cache: in a sandboxed shell $HOME/.npm may be read-only, and npm then
# dies before it ever reaches the registry. A disposable cache keeps the release
# runnable anywhere without touching the user's real npm cache.
set -eu

start=$(date +%s)
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
token_file="${HOME}/.dsh/.secrets/npm_token"
cache_dir="${TMPDIR:-/tmp}/dsh-qa-mode-npm-cache"
registry="https://registry.npmjs.org/"
pkg="dsh-qa-mode"

fail() { echo "release: $1" >&2; exit 1; }

[ -r "${token_file}" ] || fail "missing ${token_file}"

# The token reaches npm through a throwaway user config (mode 600) rather than
# `--//registry.npmjs.org/:_authToken=…`, which would put it in argv for anyone
# running `ps` to read, and in shell history along with the command. The file is
# written only for the publish and removed by the trap on every exit path.
npmrc_tmp=$(mktemp "${TMPDIR:-/tmp}/dsh-qa-mode-npmrc.XXXXXX") || fail "could not create a temporary npmrc"
chmod 600 "${npmrc_tmp}"
cleanup() { rm -f "${npmrc_tmp}"; }
trap cleanup EXIT HUP INT TERM
printf '//registry.npmjs.org/:_authToken=%s\n' "$(cat "${token_file}")" > "${npmrc_tmp}"

# npm here is only ever run with this flag set; --logs-dir keeps debug logs out
# of the read-only home too.
npm_run() {
  env -u NODE_OPTIONS npm --cache="${cache_dir}" --logs-dir="${cache_dir}/_logs" "$@"
}

cd "${root}"

# --- 0. clean tree ---------------------------------------------------------
[ -z "$(git status --porcelain)" ] || fail "working tree is dirty; commit or stash first"

# --- 1. validate before touching the version --------------------------------
# Validation used to run after `npm version`, so a failing check left a bumped
# package.json in a tree the next run refuses to start from (the clean-tree gate
# is the first thing this script does). Prove the project is releasable first;
# the bump then only happens on a tree that already passed.
npm_run run check || fail "bundle validation failed"

# The one runtime module has its own offline unit tests; a release must not
# publish a location-context.js whose parsing or injection contract is broken.
npm_run test || fail "the location-context unit tests failed"

# The verifier's self-test runs on every release: it needs no session of its own
# and proves the behavioural assertions still reject a broken composition before
# that composition is published.
node scripts/verify-session.mjs --self-test || fail "the behavioural verifier's self-test failed"

current=$(node -p "require('./package.json').version")
bump="${1:-patch}"
case "${bump}" in
  patch|minor|major) npm_run version "${bump}" --no-git-tag-version >/dev/null ;;
  *)                 npm_run version "${bump}" --no-git-tag-version >/dev/null 2>&1 \
                       || fail "not a valid bump (patch|minor|major) or SemVer version: ${bump}" ;;
esac
next=$(node -p "require('./package.json').version")
[ -n "${next}" ] || fail "could not resolve the next version"
[ "${next}" != "${current}" ] || fail "next version equals current (${current})"
echo "release: ${pkg} ${current} -> ${next}"

# --- 1b. validate again, now with the version in place ---------------------
# Cheap, and it is the only thing standing between a bad bump and a published
# version number (which is permanent: npm never lets a version be reused).
rollback() { git checkout -- package.json package-lock.json 2>/dev/null || true; }
npm_run run check || { rollback; fail "bundle validation failed at ${next}; version rolled back"; }

# --- 2. commit + tag + push ------------------------------------------------
git add -A
git commit -m "chore(release): ${pkg} v${next}"
git tag -a "v${next}" -m "${pkg} v${next}"
git push origin HEAD --follow-tags

# --- 3. publish ------------------------------------------------------------
# npm exits non-zero for a duplicate version (E409), which is the one failure
# that must NOT be retried blindly: the version is taken. But E409 also fires
# when an earlier attempt already staged the tarball, and in that case the
# version IS downloadable and only moves on the dist-tag. v1.2.0 hit exactly
# this: `npm publish` printed "+ dsh-qa-mode@1.2.0", a later retry answered
# E409 "Cannot publish over previously staged version", and the release looked
# failed while the tarball had been live for minutes.
#
# So the publish result is not taken as the verdict. The registry is asked
# instead, and E409 is tolerated when the version turns out to be there.
publish_output=$(npm_run publish \
  --userconfig="${npmrc_tmp}" \
  --registry="${registry}" \
  --access public 2>&1) || publish_rc=$?
publish_rc=${publish_rc:-0}
[ -n "${publish_output}" ] && printf '%s\n' "${publish_output}" | tail -5
if [ "${publish_rc}" -ne 0 ]; then
  case "${publish_output}" in
    *"E409"*|*"409 Conflict"*|*"previously staged"*)
      echo "release: npm reported a duplicate/conflict for ${next}; checking whether that version is in fact live before failing"
      if ! curl -fsS --max-time 8 "${registry}${pkg}/${next}" >/dev/null 2>&1; then
        fail "${pkg}@${next} is not downloadable after E409; do not retry blindly"
      fi
      ;;
    *)
      fail "npm publish failed (exit ${publish_rc}); see output above"
      ;;
  esac
fi
echo "release: npm publish accepted in $(( $(date +%s) - start ))s total"

# --- 4. quick propagation probe (never block) ------------------------------
# npm itself now says "Your package is being processed and may take a few
# minutes to become available": dist-tags.latest and the per-version document
# propagate asynchronously. A single 8s probe reports the state; waiting for
# propagation in a sleep loop used to add minutes (or 15s*36 iterations when
# the registry was flaky) to every release, including README-only bumps.
latest_of_packument() {
  curl -fsS --max-time 8 "${registry}${pkg}" 2>/dev/null \
    | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s)["dist-tags"].latest??"")}catch{console.log("")}})'
}
live=$(latest_of_packument)
if curl -fsS --max-time 8 "${registry}${pkg}/${next}" >/dev/null 2>&1; then
  echo "release: ${pkg}@${next} downloadable (dist-tags.latest=${live:-pending})"
else
  echo "release: registry propagation pending (async); npm accepted the publish"
fi

# --- 5. request the China mirror sync (fire-and-forget) --------------------
# npmmirror is an independent counter, not a proxy: one PUT queues the sync.
# Polling it to ${next} added up to 24 * (20s + 5s) on a fresh publish; the
# mirror catches up asynchronously and its state is never a release gate.
if curl -fsS --max-time 10 -X PUT "https://registry.npmmirror.com/-/package/${pkg}/syncs" >/dev/null; then
  echo "release: npmmirror sync requested (async)"
else
  echo "release: npmmirror sync request failed (non-fatal, mirror will catch up)"
fi

# --- 6. actively re-publish to all index sources (submit, never wait) -------
# Every release actively submits to every channel with a public entry —
# including sources that also auto-pull npm latest — so exposure does not
# depend on someone else's rebuild schedule. Submission is parallel and
# fire-and-forget; rebuilds remain asynchronous and are checked on demand.
npm_run run submit-indexes || echo "release: some index submissions failed (non-fatal)"
# dsh.so's market only accepts the official Submit page flow (format checks +
# security scan + server re-check). submit-dshso drives that page in headless
# Chrome and never POSTs /api/submit directly. Non-blocking: on failure the
# printed URL is the fallback.
npm_run run submit-dshso || echo "release: dsh.so official submission failed (non-fatal; retry via https://www.dsh.so/submit/)"
echo "release: indexes update asynchronously — recheck with:"
echo "release:   npm run indexes"

echo "release: ${pkg}@${next} published in $(( $(date +%s) - start ))s"

# --- 7. local sync is still on you ----------------------------------------
# Publishing does not update the copy this machine runs: the profile keeps the
# version it installed until someone replaces it, so a successful release can
# still leave the local app on the old preset. Naming it here is the last chance
# to notice.
echo "release: now sync the local profile:"
echo "release:   plugin_manager remove_bundle  target: ${pkg}"
echo "release:   plugin_manager install_bundle target: ${pkg}@${next}"
echo "release: verify package.json says \"${next}\" (not link:), and preset-qa is active"
