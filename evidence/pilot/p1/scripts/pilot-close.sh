#!/bin/bash
# Pilot step 3 for one close n: build a messy fixture, close it through MY sponsor, then verify.
# Usage: bash pilot-close.sh <n>        (run from the pilot's working directory)
# Secrets: the fixture account's key goes from keys.json into DUSTIN_ACCOUNT_SECRET of the close
# process only. It is never printed, never an argument, and DUSTIN_SPONSOR_SECRET must be unset here.
set -u
n="$1"
TARBALL="$PWD/mkaya13-stellar-dustin-0.2.0.tgz"   # absolute: see summary.md, error E1
URL="$(cat sponsor-url.txt)"
dir="results/close-$n"

if [ -n "${DUSTIN_SPONSOR_SECRET+x}" ]; then
  echo "DUSTIN_SPONSOR_SECRET is set in this shell: refusing to run the close here"; exit 90
fi
if [ -e "$dir/report.json" ]; then echo "$dir already holds a report: refusing to overwrite"; exit 91; fi
mkdir -p "$dir"

# a) the fixture
npx --yes --package "$TARBALL" dustin fixture create --profile messy > "$dir/fixture-create.txt" 2>&1
rc=$?
echo "fixture create exit code: $rc" > "$dir/exit-codes.txt"
if [ $rc -ne 0 ]; then
  echo "close $n: fixture create FAILED, exit $rc"; tail -15 "$dir/fixture-create.txt"; exit 10
fi
id="$(sed -n 's/^Fixture \([^ ]*\) (profile messy) on testnet$/\1/p' "$dir/fixture-create.txt" | tail -1)"
if [ -z "$id" ] || [ ! -f ".fixture/$id/manifest.json" ]; then
  echo "close $n: could not read the fixture id from the output"; exit 11
fi
ACC="$(node -p "require('./.fixture/$id/manifest.json').accounts.fixture")"
DST="$(node -p "require('./.fixture/$id/manifest.json').accounts.destination")"
echo "close $n: fixture $id  account $ACC  destination $DST"

# b) the close, through my sponsor's URL
DUSTIN_ACCOUNT_SECRET="$(node -p "require('./.fixture/$id/keys.json').secrets.fixture")" \
  npx --yes --package "$TARBALL" dustin close "$ACC" --to "$DST" --execute --sponsor-url "$URL" --yes \
  --report "$dir/report.json" > "$dir/close.txt" 2>&1
rc=$?
echo "close exit code: $rc" >> "$dir/exit-codes.txt"
if [ $rc -ne 0 ]; then
  echo "close $n: dustin close FAILED, exit $rc"; tail -25 "$dir/close.txt"; echo "$id" > "$dir/fixture-id.txt"; exit 20
fi
grep -E '^Dustin close receipt' "$dir/close.txt"

# c-f) Horizon's records, the 404, the audit lines, the manifest
node pilot-verify.mjs "$n" "$id"
rc=$?
echo "verify exit code: $rc" >> "$dir/exit-codes.txt"
exit $rc
