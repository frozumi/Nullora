# Статус проверки безопасности

Проверка документации описала ограничения продукта, порядок локального доступа, обработку сетевых проверок и правила распространения. Результаты автоматических проверок относятся только к конкретным сценариям. Независимый аудит кода и собранного установщика пока не опубликован. Перечень открытых проверок доступен в [TEST_RESULTS.md](TEST_RESULTS.md). Для конфиденциального сообщения используйте [SECURITY.md](../SECURITY.md).

## Что можно проверить самостоятельно

Пользователь может сверить SHA-256 скачанного файла, выбрать адрес сетевой проверки и посмотреть, какая информация остаётся на компьютере. Для проверки поведения защиты подготовьте отдельную Windows с тестовой программой и ведите наблюдение за сетью. Состояние этих проверок доступно в отчёте по версии. [Проверка загрузки](../docs/RELEASE.md) · [Данные](../docs/DATA_FLOW.md) · [Результаты испытаний](TEST_RESULTS.md).

---

# Security review status

The documentation review covered product limits, local access, connectivity checks and distribution. Automated results apply only to the tested scenarios. An independent audit of the code and packaged installer has not been published. See [TEST_RESULTS.md](TEST_RESULTS.md) for open test cases and [SECURITY.md](../SECURITY.md) for private reporting.

## What you can verify yourself

You can verify a download's SHA-256, choose the connectivity check address and inspect what stays on the computer. To verify protection behavior, prepare a separate Windows environment with a test application and observe its network traffic. See the report for the tested version. [Verify a download](../docs/RELEASE.md) · [Data](../docs/DATA_FLOW.md) · [Test results](TEST_RESULTS.md).
