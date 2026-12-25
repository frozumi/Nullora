# Nullora 1.8.1 | Release candidate

## Bubble status with incomplete evidence

A bubble no longer shows **Active** if the service's list of reserved applications is missing, malformed, or does not match the configured bubbles. The interface shows the status as unconfirmed instead. A valid, explicitly empty list still means no applications were reserved for that bubble.

This is a display and evidence-validation fix. It does not modify your configuration, network routes, or firewall rules. The release does not claim that all VPN configurations have been tested.

**Windows x64:** use `Nullora-1.8.1-Setup-x64.exe` in Assets. Its SHA-256 is listed in `SHA256SUMS.txt`.

## На русском

Если сведения службы об исключённых приложениях повреждены или неполны, Nullora больше не показывает пузырь как защищённый. При корректных данных поведение не меняется. Обновление не меняет правила сети или настройки пузырей.
