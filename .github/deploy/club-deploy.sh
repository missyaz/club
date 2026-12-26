#!/usr/bin/env bash
# 服务器端唯一的部署入口。由 GitHub Actions 的受限 SSH 公钥调用：
#   ssh ... "sha256:<网页文件的 SHA-256>" < index.html
# stdin 是待发布的 index.html；当前版本先备份，再原子替换并复核哈希。
set -euo pipefail
umask 077

DEST=/var/www/club/index.html
BACKUP_DIR=/var/backups/club
STAGE_ROOT=/var/www/.club-deploy
LOCK_FILE=/run/lock/club-deploy.lock
MIN_BYTES=1024
MAX_BYTES=16777216
KEEP_BACKUPS=20

fail() {
  printf 'club-deploy: %s\n' "$*" >&2
  exit 1
}

expected="${SSH_ORIGINAL_COMMAND:-}"
[[ "$expected" =~ ^sha256:[0-9a-f]{64}$ ]] || fail "usage: sha256:<64 lowercase hex>"
expected="${expected#sha256:}"

[[ -d /var/www/club && -d /usr/local/sbin && -d /run/lock ]] || fail "required directory missing"
install -d -m 0700 -o root -g root "$BACKUP_DIR" "$STAGE_ROOT"

exec 9>"$LOCK_FILE"
flock -w 120 9 || fail "another deployment is still running"

stage_dir=$(mktemp -d "$STAGE_ROOT/run.XXXXXX")
cleanup() { rm -rf -- "$stage_dir"; }
trap cleanup EXIT
tmp="$stage_dir/index.html"

# 最多把 16 MiB + 1 字节写入磁盘；超限流由下面的尺寸检查拒绝，不能耗尽 /var/www。
head -c $((MAX_BYTES + 1)) > "$tmp"

size=$(wc -c < "$tmp")
if (( size < MIN_BYTES || size > MAX_BYTES )); then
  fail "unexpected artifact size: $size bytes (allowed $MIN_BYTES-$MAX_BYTES)"
fi

first=$(head -c 15 -- "$tmp" | tr '[:upper:]' '[:lower:]')
[[ "$first" == '<!doctype html>' ]] || fail "artifact is not an HTML document"

actual=$(sha256sum -- "$tmp")
actual=${actual%% *}
[[ "$actual" == "$expected" ]] || fail "sha256 mismatch: expected $expected, got $actual"

if [[ -L "$DEST" || ( -e "$DEST" && ! -f "$DEST" ) ]]; then
  fail "$DEST must be a regular file"
fi

old_hash=
backup=
if [[ -f "$DEST" ]]; then
  old_hash=$(sha256sum -- "$DEST")
  old_hash=${old_hash%% *}
  if [[ "$old_hash" == "$expected" ]]; then
    printf 'UNCHANGED sha256:%s\n' "$expected"
    exit 0
  fi
  backup="$BACKUP_DIR/index-$(date -u +%Y%m%dT%H%M%S%NZ)-${old_hash:0:12}.html"
  cp -p -- "$DEST" "$backup"
  copied=$(sha256sum -- "$backup")
  copied=${copied%% *}
  [[ "$copied" == "$old_hash" ]] || fail "backup checksum mismatch"
fi

chown root:root "$tmp"
chmod 0644 "$tmp"
mv -f -- "$tmp" "$DEST"

installed=$(sha256sum -- "$DEST")
installed=${installed%% *}
if [[ "$installed" != "$expected" ]]; then
  if [[ -n "$backup" && -f "$backup" ]]; then
    rollback="$stage_dir/rollback.html"
    cp -p -- "$backup" "$rollback"
    mv -f -- "$rollback" "$DEST"
    fail "installed checksum mismatch; previous release restored"
  fi
  rm -f -- "$DEST"
  fail "installed checksum mismatch; no previous release to restore"
fi

if [[ -n "$backup" ]]; then
  # 文件名为本脚本生成，按修改时间只保留最近 KEEP_BACKUPS 份。
  ls -1t -- "$BACKUP_DIR"/index-*.html | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm -f --
fi

printf '%s deployed sha256:%s bytes:%s previous:%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$expected" "$size" "${old_hash:-none}"
