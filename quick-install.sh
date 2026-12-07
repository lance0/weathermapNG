#!/bin/bash
# Install the selected checkout into the selected LibreNMS installation.
set -Eeuo pipefail
PLUGIN_DIR="$(cd "$(dirname "$0")" && pwd -P)"
export LIBRENMS_PATH="${LIBRENMS_PATH:-/opt/librenms}"

# Drop the whole process before Composer, Git, or database writes; login sets the runtime user's HOME.
if [ "$(id -u)" -eq 0 ]; then
    if [ -f /.dockerenv ] || grep -q docker /proc/1/cgroup 2>/dev/null; then
        id librenms >/dev/null
        # `su -l` resets the environment. The container init hook runs before
        # LibreNMS writes .env, so the database settings it exports are the
        # only ones available; carry them through the privilege drop.
        env_args=()
        for var in DB_HOST DB_PORT DB_DATABASE DB_USERNAME DB_PASSWORD; do
            if [ -n "${!var+x}" ]; then
                printf -v pair '%s=%q' "$var" "${!var}"
                env_args+=("$pair")
            fi
        done
        printf -v install_command 'exec env LIBRENMS_PATH=%q %s bash %q' "$LIBRENMS_PATH" "${env_args[*]}" "$PLUGIN_DIR/quick-install.sh"
        exec su -l librenms -s /bin/bash -c "$install_command"
    fi
    echo 'Error: Do not run quick-install.sh as root; run it as the LibreNMS user.' >&2
    exit 1
fi

step=preflight
trap 'result=$?; printf "Error: %s failed (exit %s).\nRetry as the LibreNMS user: cd %q && LIBRENMS_PATH=%q ./quick-install.sh\n" "$step" "$result" "$PLUGIN_DIR" "$LIBRENMS_PATH" >&2; exit "$result"' ERR
# shellcheck source=scripts/install-common.sh
source "$PLUGIN_DIR/scripts/install-common.sh"
preflight_install_runtime

step='acquiring installer locks'
acquire_install_locks

step='checking Composer repository ownership'
repository=$(prepare_install_repository)

step='Composer install'
cd "$PLUGIN_DIR"
composer install --no-dev --optimize-autoloader --no-interaction

step='persistent Composer repository registration'
if [ -n "$repository" ]; then
    composer config --global repositories.weathermapng "$repository"
fi
cd "$LIBRENMS_PATH"
step='LibreNMS plugin registration'
./lnms plugin:add librenms/weathermapng '*' --no-interaction
step='legacy Composer repository migration'
# Retain the local lookup on registration failure; daily updates use the global entry.
composer config --unset repositories.weathermapng
step='package discovery'
php artisan package:discover --no-interaction

step='database setup'
cd "$PLUGIN_DIR"
php database/setup.php
step='plugin enablement'
cd "$LIBRENMS_PATH"
./lnms plugin:enable WeathermapNG --no-interaction
step='cache clearing'
for cache in optimize:clear route:clear view:clear config:clear cache:clear; do
    php artisan "$cache" --no-interaction
done

step='output directory setup'
mkdir -p "$PLUGIN_DIR/output/maps" "$PLUGIN_DIR/output/cache" "$PLUGIN_DIR/output/thumbnails"
for output in maps cache thumbnails; do
    [ -w "$PLUGIN_DIR/output/$output" ]
done
step='installation verification'
php "$PLUGIN_DIR/verify-deployment.php"
echo 'Installation complete: registration, database, permissions, and CLI runtime routes verified.'
echo 'Open the plugin while logged in to verify browser access; CLI checks do not verify web PHP/opcode cache freshness.'
