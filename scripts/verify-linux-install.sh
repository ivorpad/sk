#!/bin/sh
# Install sk the way the README says on a new OrbStack Ubuntu machine with
# NodeSource's Node, whose npm global folder is /usr and needs root, and check
# that no step needs sudo or prints npm's EACCES or install-scripts warnings.
# Every run starts from a new machine and deletes it after, so first-run
# failures show. Needs orb on macOS. About two minutes.
# Usage: scripts/verify-linux-install.sh [path/to/sk.tgz | @ivorpad/sk@X.Y.Z]
# With no argument it packs this checkout.
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
command -v orb >/dev/null || { echo "verify-linux: orb (OrbStack) is not installed" >&2; exit 2; }
work=$(mktemp -d)
machine="sk-verify-$$"
cleanup() { orb delete -f "$machine" >/dev/null 2>&1 || true; rm -rf "$work"; }
trap cleanup EXIT INT TERM

spec=${1:-}
if [ -z "$spec" ]; then
  (cd "$root" && npm pack --silent --pack-destination "$work" >/dev/null)
  spec=$(ls "$work"/*.tgz)
fi
case "$spec" in
  *.tgz) version=$(tar -xOzf "$spec" package/package.json | node -p 'JSON.parse(require("fs").readFileSync(0)).version') ;;
  *@*.*.*) version=${spec##*@} ;;
  *) echo "verify-linux: give a .tgz or @ivorpad/sk@X.Y.Z" >&2; exit 2 ;;
esac

echo "== new machine $machine"
orb create ubuntu "$machine" >/dev/null
# orb starts commands in the Mac's current folder; inside an sk checkout npx
# would run that project instead of the package, so every step runs from ~.
vm() { orb -m "$machine" -w / bash -lc "cd ~ && $1"; }
vm 'curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash - >/dev/null 2>&1 && sudo apt-get install -y nodejs git >/dev/null 2>&1'
[ "$(vm 'npm prefix -g')" = /usr ] || { echo "verify-linux: npm's global folder is not /usr, so this run would not test EACCES" >&2; exit 1; }
vm 'npm install -g --prefix ~/.local @openai/codex >/dev/null 2>&1'

if [ "${spec%.tgz}" != "$spec" ]; then
  orb push -m "$machine" "$spec" /home/"$(vm whoami)"/sk.tgz >/dev/null
  pkg='~/sk.tgz'
  cmd='SK_INSTALL_SPEC=$HOME/sk.tgz npx -y --package ~/sk.tgz -- sk setup empty'
else
  pkg=$spec
  cmd="npx -y $spec setup empty"
fi

# Runs a TypeScript default export in workerd, the step npm's blocked install scripts could break.
cat > "$work/codemode.mjs" <<'JS'
const r = await import(process.env.HOME + "/.local/lib/node_modules/@ivorpad/sk/dist/codemode-runtime.js");
const code = await r.scriptCode(Buffer.from("export default async (i: { n: number }) => i.n * 2"), "x.ts");
console.log((await r.runIsolate(code, [], undefined, { n: 21 })).result);
process.exit(0);
JS
orb push -m "$machine" "$work/codemode.mjs" /home/"$(vm whoami)"/codemode.mjs >/dev/null

echo "== $cmd"
fail=0
check() { if eval "$2"; then echo "ok   $1"; else echo "FAIL $1"; fail=1; fi; }
out=$(vm "$cmd 2>&1") && status=0 || status=$?
printf '%s\n' "$out" | sed 's/^/   | /'
check "setup exits 0" '[ "$status" = 0 ]'
check "no EACCES" '! printf %s "$out" | grep -q EACCES'
check "no install-scripts warning" '! printf %s "$out" | grep -q install-scripts'
check "a new login shell runs sk $version" '[ "$(vm "sk --version")" = "$version" ]'
check "nothing points into the npx cache" '! vm "grep -rl _npx ~/.sk ~/.codex" >/dev/null 2>&1'
check "Codex hooks call ~/.local/bin/sk" 'vm "grep -q /.local/bin/sk ~/.codex/hooks.json"'
check "Code Mode runs with install scripts blocked" '[ "$(vm "node ~/codemode.mjs")" = 42 ]'
plain=$(vm "npm install -g --prefix ~/plain $pkg 2>&1") || true
# A tarball or git install also lists sk's own prepare (the build), which a registry install never runs.
check "plain npm install -g asks only about workerd's install script" '! printf %s "$plain" | grep "install-scripts   " | grep -v workerd@ | grep -v "@ivorpad/sk@[^ ]* (prepare: npm run build)" | grep -q .'
check "uninstall names the ~/.local prefix" 'vm "sk uninstall" | grep -q "npm uninstall -g --prefix ~/.local @ivorpad/sk"'

[ "$fail" = 0 ] && echo "== Linux install of sk $version: all checks passed" || { echo "== Linux install of sk $version: FAILED" >&2; exit 1; }
