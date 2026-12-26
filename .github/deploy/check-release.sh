#!/usr/bin/env bash
# 在已检出待发布提交的工作区中，重新读取远端 main 并判断这次运行是否仍可发布。
# 构建阶段和部署阶段各调用一次；只依赖 git，不打印或使用部署凭据。
set -euo pipefail

fail() {
  printf 'check-release: %s\n' "$*" >&2
  exit 1
}

ref="${GITHUB_REF:-}"
[[ -n "$ref" ]] || fail "GITHUB_REF is missing"
head_sha=$(git rev-parse --verify HEAD) || fail "cannot resolve HEAD"
if [[ -n "${GITHUB_SHA:-}" && "$GITHUB_SHA" != "$head_sha" ]]; then
  fail "checked-out commit ${head_sha} does not match GITHUB_SHA ${GITHUB_SHA}"
fi

# 每次都请求远端，而不是信任 checkout 时的 origin/main 缓存。当前仓库公开，
# 所以这里不需要在 runner 上保留 GitHub 凭据。
git fetch --no-tags --force origin '+refs/heads/main:refs/remotes/origin/main' \
  || fail "cannot fetch the current main; refusing to release"
main_sha=$(git rev-parse --verify refs/remotes/origin/main)

case "$ref" in
  refs/heads/main)
    [[ "$head_sha" == "$main_sha" ]] \
      || fail "run commit ${head_sha} is no longer current main (${main_sha}); refusing to deploy a stale release"
    printf 'current main verified: %s\n' "$main_sha"
    ;;
  refs/tags/v*)
    if ! git merge-base --is-ancestor "$main_sha" "$head_sha"; then
      fail "tag ${ref#refs/tags/} at ${head_sha} does not contain current main (${main_sha}); refusing to release"
    fi
    printf 'tag contains current main: %s\n' "$main_sha"
    ;;
  *)
    fail "unsupported release ref: ${ref}"
    ;;
esac
