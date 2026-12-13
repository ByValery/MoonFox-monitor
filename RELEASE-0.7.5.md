# MoonFox monitor v0.7.5

## Что нового

- Карточки сайтов и устройств с календарём доступности, статистикой за 30, 90 и 365 дней и журналом инцидентов.
- Индивидуальные пороги, подтверждение сбоев, зависимости устройств и ежедневное расписание тишины.
- Настраиваемая главная страница, полноэкранный режим и показатели работы самого MoonFox.
- Часовые сводки за год, автоматические резервные копии и отчёты без ограничения в 200 000 измерений.
- Команды Telegram, ежедневная сводка и фоновая отправка уведомлений.
- Базовая поддержка SNMPv2c для чтения времени работы агента. Дополнительная установка службы Windows и значка в трее.
- Исправлены обработка HTTP 404, зависшие запросы интерфейса и потеря правок во время проверки.

**Установка.** Для запуска исходников через RUN.cmd требуется Python 3.10+. Служба и трей требуют портативного Python в runtime/python. Перед обновлением остановите MoonFox и сохраните копию data. При обновлении оставьте data и runtime на месте.

## What's new

- Site and device details with availability calendars, 30/90/365-day statistics and incident history.
- Per-object thresholds, failure confirmation, device dependencies and daily quiet hours.
- Customizable dashboard, fullscreen mode and MoonFox health indicators.
- One year of hourly summaries, daily backups and reports without the 200,000-sample cap.
- Telegram commands, daily summaries and background notification delivery.
- Basic SNMPv2c agent uptime monitoring and optional Windows service and tray installation.
- Fixes for HTTP 404 handling, stalled dashboard requests and edits lost during checks.

**Installation.** The source package requires Python 3.10+ for RUN.cmd. The service and tray require portable Python in runtime/python. Stop MoonFox and back up data before upgrading. Keep your data and runtime folders in place.
