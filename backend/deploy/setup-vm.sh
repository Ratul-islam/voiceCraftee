#!/usr/bin/env bash
# One-time setup of a fresh Debian or Ubuntu VM: Docker, rsync, 4 GB of swap and the app's folder.
# deploy.sh runs it by itself when Docker isn't there yet. By hand:
#   ssh <you>@<vm> 'sudo bash -s' < backend/deploy/setup-vm.sh
# Safe to run again: each step is skipped when it's already done.
set -euo pipefail

user=${SUDO_USER:?run it with sudo, as the user that deploys}
dir=/opt/voicecraftee

if ! command -v rsync >/dev/null; then
  apt-get update -qq
  apt-get install -y -qq rsync
fi

# Docker Engine and the compose plugin, from Docker's own packages
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker
# Lets the deploying user run docker without sudo (from their next login)
usermod -aG docker "$user"

# Swap, so a burst of memory (Kokoro, an image build) slows the VM down instead of killing a process
if [ -z "$(swapon --show --noheadings)" ]; then
  fallocate -l 4G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
  # Use it only when memory is really short
  echo 'vm.swappiness=10' > /etc/sysctl.d/99-swappiness.conf
  sysctl -q -p /etc/sysctl.d/99-swappiness.conf
fi

install -d -o "$user" -g "$user" "$dir"
# The API container runs as uid 1000 and reads the keys in here
install -d -m 755 "$dir/secrets"

echo "VM ready: $(docker --version), swap $(free -h | awk '/^Swap:/ {print $2}')"
