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
  --access public 2>&1)
publish_rc=$?
[ -n "${publish_output}" ] && printf '%s\n' "${publish_output}" | tail -5
if [ "${publish_rc}" -ne 0 ]; then
  case "${publish_output}" in
    *"E409"*|*"409 Conflict"*|*"previously staged"*)
      echo "release: npm reported a duplicate/conflict for ${next}; checking whether that version is in fact live before failing"
      ;;
    *)
      fail "npm publish failed (exit ${publish_rc}); see output above"
      ;;
  esac
fi

# --- 4. prove it is live ---------------------------------------------------
# A "+ pkg@x" line from npm does not mean the version is downloadable, and a
# downloadable version does not mean `dist-tags.latest` points at it yet: the
# per-version document appears first and the packument's dist-tags follow.
#
# Polling them in two separate steps is what made v1.1.0 report a failure on a
# release that had in fact succeeded: the version endpoint answered 200, the
# next request for dist-tags still said 1.0.11, and the check failed on a race
# rather than on a problem. Both conditions are polled together here.
latest_of_packument() {
  curl -fsS --max-time 20 "${registry}${pkg}" 2>/dev/null \
    | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s)["dist-tags"].latest??"")}catch{console.log("")}})'
}
i=0
live=""
until [ "${live}" = "${next}" ] \
  && curl -fsS --max-time 20 "${registry}${pkg}/${next}" >/dev/null 2>&1; do
  i=$((i + 1))
  if [ "${i}" -gt 36 ]; then
    # The tarball can be live while dist-tags still trails it. Before failing,
    # ask the registry directly whether the version is downloadable — that is
    # the real question this step exists to answer.
    if curl -fsS --max-time 20 "${registry}${pkg}/${next}" >/dev/null 2>&1; then
      echo "release: ${pkg}@${next} is downloadable but dist-tags.latest is still ${live:-unreadable} after 180s."
      echo "release: this is registry propagation lag, not a failed publish — the dist-tag will catch up."
      echo "release: to point it now: curl -X PUT -H 'Authorization: Bearer <token>' \\"
      echo "release:   -H 'Content-Type: application/json' -d '\"${next}\"' ${registry}-/package/${pkg}/dist-tags/latest"
      live="${live:-unreadable}"
      break
    fi
    fail "${pkg}@${next} is not downloadable after 180s (dist-tags.latest=${live:-unreadable}); the publish did not land — do not retry blindly, check the npm output above"
  fi
  sleep 5
  live=$(latest_of_packument)
done
if [ "${live}" = "${next}" ]; then
  echo "release: npm latest = ${live}"
fi

# --- 5. sync the China mirror ---------------------------------------------
# npmmirror is an independent counter, not a proxy, so a fresh publish needs an
# explicit sync request before the mirror serves it.
curl -fsS --max-time 30 -X PUT "https://registry.npmmirror.com/-/package/${pkg}/syncs" >/dev/null \
  || echo "release: npmmirror sync request failed (non-fatal, mirror will catch up)"
i=0
until [ "$(curl -fsS --max-time 20 "https://registry.npmmirror.com/${pkg}" 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s)["dist-tags"].latest)}catch{console.log("")}})' 2>/dev/null)" = "${next}" ]; do
  i=$((i + 1))
  [ "${i}" -le 24 ] || { echo "release: npmmirror not at ${next} yet (mirror lag, not a failure)"; break; }
  sleep 5
done
echo "release: npmmirror checked"

# --- 6. index sources ------------------------------------------------------
# Five user-designated indexes. dsh.so rebuilds from npm on its own; dshopen/
# dshfind/xivie-a were registered once by issue/PR and then follow npm. This
# step verifies all five rather than assuming registration means listed.
#
# The exit code distinguishes the two outcomes that must not be conflated:
#   2 = an index was unreachable, so its listing state is UNPROVEN. That is a
#       technical failure of this release's verification, not index lag.
#   1 = every index answered, some are absent/behind. Expected right after a
#       publish (the indexers rebuild on their own schedule) and not a failure.
# Swallowing both with `|| echo` is what used to make an unverifiable release
# read as a green one.
node scripts/check-indexes.mjs && index_rc=0 || index_rc=$?
if [ "${index_rc}" -eq 2 ]; then
  fail "index verification failed: an index was unreachable, so its state is unproven"
elif [ "${index_rc}" -eq 1 ]; then
  echo "release: some indexes are absent/behind (normal lag; npm latest is the release gate)"
fi

echo "release: ${pkg}@${next} published and verified"

# --- 7. local sync is still on you ----------------------------------------
# Publishing does not update the copy this machine runs: the profile keeps the
# version it installed until someone replaces it, so a successful release can
# still leave the local app on the old preset. Naming it here is the last chance
# to notice.
echo "release: now sync the local profile:"
echo "release:   plugin_manager remove_bundle  target: ${pkg}"
echo "release:   plugin_manager install_bundle target: ${pkg}@${next}"
echo "release: verify package.json says \"${next}\" (not link:), and preset-qa is active"
