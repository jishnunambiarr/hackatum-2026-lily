#!/bin/bash
set -eu
cd "$(dirname "$0")"
if [[ ! -d build/Lily.app ]]; then scripts/build-app.sh; fi
if [[ ! -e .env ]]; then
    (umask 077 && printf 'OPENAI_API_KEY=\nLILY_MODEL_ID=gpt-5.4\n' > .env)
fi
if [[ -z "${OPENAI_API_KEY:-}" ]] && ! grep -Eq '^OPENAI_API_KEY=.+$' .env; then
    echo 'Add your OpenAI API key to .env, save, then run Start Lily.command again.'
    open -e .env
    exit 1
fi
if lsof -nP -iTCP:8787 -sTCP:LISTEN -t >/dev/null 2>&1; then
    echo 'Port 8787 is already in use. Stop the existing Lily gateway before starting another.'
    exit 1
fi
node --env-file=.env worker/server.mjs &
gateway=$!
trap 'kill "$gateway" 2>/dev/null || true' EXIT
sleep 0.4
if ! kill -0 "$gateway" 2>/dev/null; then
    echo 'The Lily gateway could not start. Check the error above.'
    exit 1
fi
open build/Lily.app
echo 'Keep this Terminal window open while using Lily. Press Control-C to stop the gateway.'
wait "$gateway"
