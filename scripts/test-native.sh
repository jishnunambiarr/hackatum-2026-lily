#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build/module-cache
swiftc -parse-as-library -module-cache-path build/module-cache \
    leanring-buddy/{CompanionScreenCaptureUtility,TeachingBoard,LectureSession,Dictation}.swift \
    tests/SessionTests.swift -o build/session-tests
build/session-tests
