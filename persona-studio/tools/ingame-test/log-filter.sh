#!/usr/bin/env bash
# Prints a server log without the library/download/cookie/remap noise.  Usage: log-filter.sh <latest.log> [extra grep -E pattern to keep]
f=${1:?log file}
grep -vE "cookie|Loading library|Downloaded library|SpigotLibraryLoader|CraftEngine\] (Downloading|Successfully|Remapping)|Downloaded Vanilla|hikari|flyway|Remapp|Nag author|ADMINISTRATIVE OR ROOT|OPENING YOURSELF|root-minecraft|^\[[0-9:]+\] \[[^]]*\]: \*+$" "$f" | cut -c1-${WIDTH:-320} | { if [ -n "${2:-}" ]; then grep -E "$2"; else cat; fi; }
