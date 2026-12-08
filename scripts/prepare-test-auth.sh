#!/bin/sh
set -eu
# Fetch the upstream Linux x86-64 test executable and its SQL migrations.
# This script installs nothing globally and never opens a network listener.
case "$(uname -s)-$(uname -m)" in Linux-x86_64) ;; *) echo 'Use a native Supabase Auth release and set TEST_AUTH_DIR.' >&2; exit 1;; esac
version=v2.199.0
base="${XDG_CACHE_HOME:-$HOME/.cache}/maks-venue-tests"
dest="$base/auth-$version"
mkdir -p "$base"
if [ ! -x "$dest/auth" ]; then
  work=$(mktemp -d "$base/prep.XXXXXXXX")
  trap 'rm -rf "$work"' EXIT
  curl -fsSL --retry 2 "https://github.com/supabase/auth/releases/download/$version/auth-$version-amd64.tar.xz" -o "$work/auth.tar.xz"
  (cd "$work" && echo '056ed85d91c2077746fbf639e19ffdd557460c561139dada217f9560606d6852  auth.tar.xz' | sha256sum -c - >&2)
  mkdir "$work/release"
  tar -xJf "$work/auth.tar.xz" -C "$work/release"
  mv -T "$work/release" "$dest" || test -x "$dest/auth"
fi
printf '%s\n' "$dest"
