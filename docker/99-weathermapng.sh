#!/usr/bin/with-contenv bash
# Install/upgrade the plugin once LibreNMS has written .env and migrated the
# database.
#
# Old LibreNMS images ran /etc/cont-init.d after configuration; current images
# run it in the init stage, before the s6 "config" oneshot creates .env and
# migrates. There, append the install to config-main (the migration/seed step
# run by that oneshot): nginx/php-fpm depend on config, so a failed install
# still stops the container before web service, and the install sees a fully
# migrated database and the .env written by the image.
set -Eeuo pipefail

PLUGIN="${LIBRENMS_PATH:-/opt/librenms}/html/plugins/WeathermapNG"
CONFIG=/etc/s6-overlay/scripts/config-main

install() {
    exec bash "$PLUGIN/quick-install.sh"
}

if [ -f "$CONFIG" ] && [ -d /etc/s6-overlay/s6-rc.d ]; then
    if ! grep -q 'WeathermapNG install hook' "$CONFIG"; then
        cat >> "$CONFIG" <<EOS

# WeathermapNG install hook: run after LibreNMS configuration and migrations.
bash $(printf '%q' "$PLUGIN/quick-install.sh")
EOS
    fi
    exit 0
fi

# Older images initialized the database before running /etc/cont-init.d.
install
