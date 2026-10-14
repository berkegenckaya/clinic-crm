#!/bin/bash
# First boot of the app host (Amazon Linux 2023, arm64). Everything else —
# containers, proxy, Valkey — is installed by Kamal.
set -euxo pipefail

dnf install -y docker
systemctl enable --now docker

# Kamal deploy user. SSH is reachable only through SSM Session Manager
# (security group has no port 22); this key is the second factor.
useradd --create-home --groups docker deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
echo '${deploy_ssh_public_key}' > /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys

# Automatic security updates.
dnf install -y dnf-automatic
sed -i 's/^apply_updates = .*/apply_updates = yes/' /etc/dnf/automatic.conf
systemctl enable --now dnf-automatic.timer
