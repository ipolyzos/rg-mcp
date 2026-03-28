#!/usr/bin/env sh
# Unset legacy devdir env that some IDEs inject for node-gyp; npm ≥10 warns
# "Unknown env config devdir". Usage: sh scripts/npm.sh run build
unset npm_config_devdir 2>/dev/null
unset NPM_CONFIG_DEVDIR 2>/dev/null
exec npm "$@"
