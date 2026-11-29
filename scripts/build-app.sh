#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
bundle="build/Lily.app"
mkdir -p "$bundle/Contents/MacOS" "$bundle/Contents/Resources" build/module-cache
swiftc -O -swift-version 5 -target "$(uname -m)-apple-macos14.2" -parse-as-library \
  -module-cache-path build/module-cache leanring-buddy/*.swift -o "$bundle/Contents/MacOS/Lily"
cp leanring-buddy/Info.plist "$bundle/Contents/Info.plist"
for entry in 'CFBundleExecutable Lily' 'CFBundleIdentifier org.hackatum.lily' 'CFBundleName Lily' \
  'CFBundlePackageType APPL' 'CFBundleVersion 1' 'CFBundleShortVersionString 0.1' 'LSMinimumSystemVersion 14.2'; do
  /usr/libexec/PlistBuddy -c "Add :${entry%% *} string ${entry#* }" "$bundle/Contents/Info.plist"
done
cp LICENSE "$bundle/Contents/Resources/LICENSE"
signing_identity="${LILY_SIGNING_IDENTITY:-}"
if [[ -z "$signing_identity" ]]; then
  signing_identity="$(security find-identity -v -p codesigning | sed -nE 's/^[[:space:]]*[0-9]+\) ([A-F0-9]+) "Apple Development:.*$/\1/p' | head -1)"
fi
codesign --force --sign "${signing_identity:--}" "$bundle"
codesign --verify --strict "$bundle"
echo "Built $bundle"
