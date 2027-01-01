#!/bin/sh
set -eu

if [ "$#" -ne 3 ]; then
  echo "Usage: $0 armel|armhf RUNTIME_DIRECTORY ASSET_DIRECTORY" >&2
  exit 2
fi

KINDLE_ABI=$1
RUNTIME=$2
ASSETS=$3
ANKINK_ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
. "$ANKINK_ROOT/scripts/kindle-abi.sh"
kindle_abi_configure "$KINDLE_ABI"

case "$KINDLE_ABI" in
  armel) PORT=19257; STUB_PORT=19267; REDIR_PORT=19277; SINK_PORT=19287 ;;
  armhf) PORT=19258; STUB_PORT=19268; REDIR_PORT=19278; SINK_PORT=19288 ;;
esac

SMOKE_ROOT=$(mktemp -d "${TMPDIR:-/tmp}/ankink-$KINDLE_ABI-smoke.XXXXXX")
SMOKE_LOG="$SMOKE_ROOT/ankinkd.log"
SINK_HIT_FILE="$SMOKE_ROOT/sink_hit.txt"
SMOKE_PID=
STUB_PID=
mkdir -p "$SMOKE_ROOT/data"

stop_daemon() {
  if [ -n "$SMOKE_PID" ] && kill -0 "$SMOKE_PID" 2>/dev/null; then
    kill -TERM "$SMOKE_PID" 2>/dev/null || true
    wait "$SMOKE_PID" 2>/dev/null || true
  fi
  SMOKE_PID=
}

cleanup() {
  stop_daemon
  if [ -n "$STUB_PID" ] && kill -0 "$STUB_PID" 2>/dev/null; then
    kill -TERM "$STUB_PID" 2>/dev/null || true
    wait "$STUB_PID" 2>/dev/null || true
  fi
  rm -rf "$SMOKE_ROOT"
}
trap cleanup EXIT HUP INT TERM

start_and_wait() {
  : > "$SMOKE_LOG"
  qemu-arm -r 3.0.35 "$RUNTIME/lib/$KINDLE_LOADER" \
    --library-path "$RUNTIME/lib" "$RUNTIME/bin/ankinkd" \
    --simulator \
    --collection "$SMOKE_ROOT/collection.anki2" \
    --assets "$ASSETS" \
    --simulator-assets "$ANKINK_ROOT/simulator" \
    --data-dir "$SMOKE_ROOT/data" \
    --ca-bundle "$RUNTIME/etc/ca-certificates.crt" \
    --port "$PORT" >"$SMOKE_LOG" 2>&1 &
  SMOKE_PID=$!

  ATTEMPT=0
  while [ "$ATTEMPT" -lt 120 ]; do
    if curl -fs "http://127.0.0.1:$PORT/api/status" | grep -q '"type":"status"'; then
      return 0
    fi
    if ! kill -0 "$SMOKE_PID" 2>/dev/null; then
      cat "$SMOKE_LOG" >&2
      exit 1
    fi
    ATTEMPT=$((ATTEMPT + 1))
    sleep 0.25
  done
  cat "$SMOKE_LOG" >&2
  echo "$KINDLE_ABI backend did not become ready under QEMU" >&2
  exit 1
}

# 1. Legacy host-key without auth-v1.conf MUST fail closed (never fall back to AnkiWeb or auto-migrate)
printf 'legacy_secret_key\n' > "$SMOKE_ROOT/data/host-key"
chmod 600 "$SMOKE_ROOT/data/host-key"
start_and_wait
STATUS_JSON=$(curl -fs "http://127.0.0.1:$PORT/api/status")
printf '%s\n' "$STATUS_JSON" | grep -q '"authenticated":false'
printf '%s\n' "$STATUS_JSON" | grep -q '"syncServerType":"none"'
test -f "$SMOKE_ROOT/data/host-key"
stop_daemon
echo "[QEMU-AUTH 1/7] Legacy host-key fail-closed (no AnkiWeb fallback, file preserved): PASS"

# 2. Malformed/incomplete auth-v1.conf (custom server missing endpoint) MUST fail closed
cat > "$SMOKE_ROOT/data/auth-v1.conf" <<'EOF'
version=1
server_type=custom
endpoint=
host_key=broken_custom_key
EOF
chmod 600 "$SMOKE_ROOT/data/auth-v1.conf"
start_and_wait
STATUS_JSON=$(curl -fs "http://127.0.0.1:$PORT/api/status")
printf '%s\n' "$STATUS_JSON" | grep -q '"authenticated":false'
printf '%s\n' "$STATUS_JSON" | grep -q '"syncServerType":"none"'
stop_daemon
echo "[QEMU-AUTH 2/7] Malformed/incomplete auth-v1.conf fail-closed: PASS"

# 3. Valid custom auth-v1.conf restores & canonicalizes trailing slash; unsafe login URLs rejected
cat > "$SMOKE_ROOT/data/auth-v1.conf" <<EOF
version=1
server_type=custom
endpoint=http://127.0.0.1:$STUB_PORT
host_key=restored_test_hkey
EOF
chmod 600 "$SMOKE_ROOT/data/auth-v1.conf"
start_and_wait
STATUS_JSON=$(curl -fs "http://127.0.0.1:$PORT/api/status")
printf '%s\n' "$STATUS_JSON" | grep -q '"authenticated":true'
printf '%s\n' "$STATUS_JSON" | grep -q '"syncServerType":"custom"'
printf '%s\n' "$STATUS_JSON" | grep -q "\"syncEndpoint\":\"http://127.0.0.1:$STUB_PORT/\""

BAD_CREDS_URL=$(curl -fs -X POST "http://127.0.0.1:$PORT/api/auth/login" \
  -d "username=u&password=p&endpoint=http%3A%2F%2Fuser%3Apass%40127.0.0.1%3A8080%2F")
printf '%s\n' "$BAD_CREDS_URL" | grep -q '"type":"error"'
BAD_QUERY_URL=$(curl -fs -X POST "http://127.0.0.1:$PORT/api/auth/login" \
  -d "username=u&password=p&endpoint=http%3A%2F%2F127.0.0.1%3A8080%2F%3Fq%3D1")
printf '%s\n' "$BAD_QUERY_URL" | grep -q '"type":"error"'
echo "[QEMU-AUTH 3/7] Custom auth-v1.conf restart recovery + unsafe URL rejection: PASS"

# 4. Logout removes persistent authentication and resets runtime state
LOGOUT_JSON=$(curl -fs -X POST "http://127.0.0.1:$PORT/api/auth/logout" -d "")
printf '%s\n' "$LOGOUT_JSON" | grep -q '"type":"signed-out"'
test ! -e "$SMOKE_ROOT/data/auth-v1.conf"
test ! -e "$SMOKE_ROOT/data/host-key"
STATUS_JSON=$(curl -fs "http://127.0.0.1:$PORT/api/status")
printf '%s\n' "$STATUS_JSON" | grep -q '"authenticated":false'
printf '%s\n' "$STATUS_JSON" | grep -q '"syncServerType":"none"'
echo "[QEMU-AUTH 4/7] Logout removes persistent auth & resets status: PASS"

# 5, 6 & 7. Mandatory Perl TCP stub (guaranteed installed in Dockerfile.kindle):
#   - EISDIR persistence fault injection clears in-memory auth
#   - Atomic 0600 auth-v1.conf persistence with canonical endpoint
#   - Cross-origin HTTP 307 redirect refused AND controlled second listener receives ZERO requests
command -v perl >/dev/null 2>&1 || {
  echo "perl is required for mandatory QEMU auth fault-injection checks" >&2
  exit 1
}

perl - "$STUB_PORT" "$REDIR_PORT" "$SINK_PORT" "$SINK_HIT_FILE" <<'PL' &
use strict;
use warnings;
use IO::Socket::INET;
use IO::Select;

my ($ok_port, $redir_port, $sink_port, $sink_file) = @ARGV;
my $payload = pack("H*", "28b52ffd0058910100") . '{"key":"26aef033203fc3655de5620300a76ee0e2081444"}';
my $ok_resp = "HTTP/1.1 200 OK\r\nanki-original-size: 50\r\nContent-Length: " . length($payload) . "\r\nConnection: close\r\n\r\n" . $payload;
my $redir_resp = "HTTP/1.1 307 Temporary Redirect\r\nLocation: http://127.0.0.1:$sink_port/sync/hostKey\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
my $sink_resp = "HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nOK";

my $s_ok = IO::Socket::INET->new(LocalAddr => '127.0.0.1', LocalPort => $ok_port, Proto => 'tcp', Listen => 8, ReuseAddr => 1) or die $!;
my $s_re = IO::Socket::INET->new(LocalAddr => '127.0.0.1', LocalPort => $redir_port, Proto => 'tcp', Listen => 8, ReuseAddr => 1) or die $!;
my $s_sk = IO::Socket::INET->new(LocalAddr => '127.0.0.1', LocalPort => $sink_port, Proto => 'tcp', Listen => 8, ReuseAddr => 1) or die $!;

my $sel = IO::Select->new($s_ok, $s_re, $s_sk);
while (my @ready = $sel->can_read()) {
  for my $sock (@ready) {
    my $c = $sock->accept() or next;
    my $buf = '';
    sysread($c, $buf, 4096);
    if ($sock == $s_ok) {
      syswrite($c, $ok_resp);
    } elsif ($sock == $s_re) {
      syswrite($c, $redir_resp);
    } elsif ($sock == $s_sk) {
      open(my $fh, '>>', $sink_file);
      print $fh "HIT\n";
      close($fh);
      syswrite($c, $sink_resp);
    }
    close($c);
  }
}
PL
STUB_PID=$!
sleep 0.5

# 5. Fault injection: directory at auth-v1.conf forces atomic rename() EISDIR even as root
mkdir "$SMOKE_ROOT/data/auth-v1.conf"
FAIL_LOGIN=$(curl -fs -X POST "http://127.0.0.1:$PORT/api/auth/login" \
  -d "username=u&password=p&endpoint=http%3A%2F%2F127.0.0.1%3A$STUB_PORT")
printf '%s\n' "$FAIL_LOGIN" | grep -q '"type":"error"'
STATUS_AFTER_FAIL=$(curl -fs "http://127.0.0.1:$PORT/api/status")
printf '%s\n' "$STATUS_AFTER_FAIL" | grep -q '"authenticated":false'
echo "[QEMU-AUTH 5/7] Persistence failure (EISDIR) clears in-memory auth & blocks sync: PASS"

# 6. Atomic 0600 auth-v1.conf creation & canonical endpoint
rmdir "$SMOKE_ROOT/data/auth-v1.conf"
OK_LOGIN=$(curl -fs -X POST "http://127.0.0.1:$PORT/api/auth/login" \
  -d "username=u&password=p&endpoint=http%3A%2F%2F127.0.0.1%3A$STUB_PORT")
printf '%s\n' "$OK_LOGIN" | grep -q '"type":"authenticated"'
test -f "$SMOKE_ROOT/data/auth-v1.conf"
PERM=$(stat -c '%a' "$SMOKE_ROOT/data/auth-v1.conf")
test "$PERM" = "600"
grep -Fx "version=1" "$SMOKE_ROOT/data/auth-v1.conf" >/dev/null
grep -Fx "server_type=custom" "$SMOKE_ROOT/data/auth-v1.conf" >/dev/null
grep -Fx "endpoint=http://127.0.0.1:$STUB_PORT/" "$SMOKE_ROOT/data/auth-v1.conf" >/dev/null
STATUS_AFTER_OK=$(curl -fs "http://127.0.0.1:$PORT/api/status")
printf '%s\n' "$STATUS_AFTER_OK" | grep -q '"authenticated":true'
echo "[QEMU-AUTH 6/7] Atomic auth-v1.conf created with 0600 mode & canonical endpoint: PASS"

# 7. Cross-origin HTTP 307 redirect refused AND controlled second listener receives ZERO requests
REDIR_LOGIN=$(curl -fs -X POST "http://127.0.0.1:$PORT/api/auth/login" \
  -d "username=u&password=p&endpoint=http%3A%2F%2F127.0.0.1%3A$REDIR_PORT")
printf '%s\n' "$REDIR_LOGIN" | grep -q '"type":"error"'
test ! -s "$SINK_HIT_FILE"
echo "[QEMU-AUTH 7/7] Cross-origin HTTP 307 redirect refused & controlled sink received 0 requests: PASS"

# 8. Unconditional full-download confirm=1 enforcement + rotationSupported=false verification
UNCONFIRMED_DL=$(curl -fs -X POST "http://127.0.0.1:$PORT/api/sync/full-download" -d "")
printf '%s\n' "$UNCONFIRMED_DL" | grep -q '"category":"confirmation"'
SETTINGS_JSON=$(curl -fs "http://127.0.0.1:$PORT/api/settings")
printf '%s\n' "$SETTINGS_JSON" | grep -q '"rotationSupported":false'
echo "[QEMU-SAFETY 8/8] Unconditional full-download confirm=1 & rotationSupported=false verified: PASS"

stop_daemon
echo "Started $KINDLE_ABI Rust/C++ backend, verified /api/status, and passed ALL 8/8 QEMU safety checks."
