# Nullora 1.6.0 · Release candidate

## Что нового

### Предпросмотр изменений
- Перед подтверждением ослабления правил отображаются изменения режима, выбранных приложений и пузырей.
- Приложения, остающиеся в другом пузыре, показаны отдельно. Неоднозначный путь обозначается как неопределённость, а не доказанная защита.
- Отмена по умолчанию, Escape, явное применение. При обнаружении изменившихся настроек требуется повторная проверка. Существующее подтверждение службы сохранено.

### Мастер настройки
- Различает ошибку, реальный пустой результат и успешно прочитанные данные.
- Можно повторить сканирование или продолжить без него; запоздалый результат не заменяет новый.

### Диагностика
- Пустые, неполные и противоречивые ответы не показываются как успешные.
- Значимое изменение снимка автоматически делает прежнюю проверку устаревшей.

### Стабильность
- Индикатор не показывает подтверждённую защиту при применении настроек, недоступном или несовпадающем режиме; фактические тревоги остаются видимыми.
- Устранены гонки между чтением состояния, сохранением профиля и параллельными ответами; потеря доступа не может быть скрыта прежним успешным ответом.
- Сохранено компактное отображение и управление клавиатурой.

## Проверки / Validation

98/98 Node приложения + 6/6 установщика, 24/24 визуальных сценария диалога, 7/7 сценариев мастера и отдельные функциональные проверки; подробнее в [TEST_RESULTS.md](../security/TEST_RESULTS.md). Source candidate: повтор полного браузерного набора, нативная Rust сборка сканера и независимая Windows/VPN-приёмка ещё не проведены.

## English summary

An advisory preview in the existing confirmation shows the selected applications, groups and scope that would change, with safe cancellation and a fresh policy check before any confirmed retry. Onboarding distinguishes a real empty scan from failure; diagnostics distinguish unknown/missing evidence from success; asynchronous status/policy responses remain ordered. The service authorization gates and hold-to-confirm behavior are unchanged.

98 UI Node tests, 6 setup Node tests, isolated browser component/flow checks passed. This is a source candidate; native installation and independent VPN/WFP acceptance remain pending.
