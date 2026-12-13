# NikaS House

Автономная интеграция основной эксплуатационной панели Home Assistant NikaS «Дом».

Первый выпуск является точным техническим выделением действующей панели из
`NikaSir/ha-contract-generated-ui` версии `0.38.2`, коммит
`f5bff8145eef20475cf3e3f9f470e94d564b72fc`. Состав сущностей и правила расчёта
состояний унаследованы из этой панели.

## Версии и маршрут

| Компонент | Значение |
| --- | --- |
| Домен | `nikas_house` |
| Интеграция | `NikaS House` `0.1.5-beta011` |
| Интерфейс | `UI v1.0.3-beta010` |
| Новый маршрут | `/dashboard-house-v13/home` |
| Сохранённый действующий маршрут | `/dashboard-house-v12/home` |
| Публикация | ветка `main`, без GitHub Releases |

Интеграция регистрирует только `dashboard-house-v13`. Если этот путь уже занят,
она не удаляет и не заменяет владельца маршрута. Старые YAML-панели и интеграция
`contract_generated_ui` не изменяются.

## Оформление панели

В «Дом сейчас» светло-зелёные карточки показывают норму, светло-жёлтые — активность,
розовые с оранжевыми значками — отклонение или неполные данные. Те же цвета
используются в табличках окон, ворот и входной двери. Погода и дата имеют
бледно-голубой фон. Статусы сохраняют текстовые подписи.

При ширине панели от 940 CSS px вкладки «Обзор», «Помещения», «Телеметрия»,
«Статистика» и «Настройки» занимают равные колонки в шапке. На узком экране
они располагаются внизу. Полные версии UI и интеграции доступны в «Настройках».
[Компоновка и приёмка](docs/HOUSE_VISUAL_STATE_SCENE.md).

## Границы проекта

Репозиторий содержит только House-контракт, House-манифест, интеграцию
`custom_components/nikas_house`, автономный frontend, локальный WebP-ассет,
схемы, проверки и документацию. Реализации панелей «Помещения», «Действия»,
«Инфраструктура», «Доступ» и оборудования сюда не входят.

Проверенные внешние переходы:

| Карточка | Маршрут |
| --- | --- |
| Обзор | `/dashboard-house-v13/home` |
| Помещения | `/dashboard-rooms-v11/rooms` |
| Телеметрия | `/dashboard-house-v13/telemetry` |
| Статистика | `/dashboard-house-v13/statistics` |
| Настройки | `/dashboard-house-v13/settings` |
| Действия в «Телеметрии» | `/dashboard-actions/home` |
| Инфраструктура в «Телеметрии» | `/dashboard-infrastructure/overview` |
| Вода | `/dashboard-water` |
| Электросеть | `/dashboard-lider` |
| Интернет | `/dashboard-keenetic` |
| Климат | `/dashboard-zont#zones` («Зоны», термоголовки) |
| Отопление | `/dashboard-zont` |
| Ворота и точки доступа | `/dashboard-access-v1/home` |

Панель «Учёт воды» остаётся автономной и принадлежит репозиторию
`ha-water-accounting`; House содержит только явную внешнюю ссылку на
`/dashboard-water`.

Плашка «Отопление» показывает ошибки обоих котлов и давление теплоносителя.
Розовый фон выделяет ошибку, давление ниже 1,6 бар или неполные данные.
Подпись уточняет причину. Оранжевое пламя показывает активность котлов.
Для источников диагностики можно задать проверенные роли
`heating_pressure` (датчик в барах), `heating_main_error` и
`heating_reserve_error` в приватном инвентаре. При обновлении существующей
установки House ищет недостающие источники в ZONT по уже привязанным котлам
и датчику ГВС.

## Автономность и приватный инвентарь

JavaScript, Python-модули и изображения загружаются только из
`custom_components/nikas_house`. Статические URL начинаются с
`/nikas_house/frontend/`, а web components, bootstrap-ключ и ключ масштаба имеют
собственные имена, поэтому версии v12 и v13 могут работать одновременно.

Реальные `entity_id` не публикуются. При первом запуске, только если
`/config/nikas_house/inventory/` пуст, интеграция находит существующий проверенный
House-инвентарь в `/config/contract_generated_ui/inventory/`, выбирает из него
только полный набор `house.home.*` со статусом `verified` и атомарно копирует в
собственный каталог. Исходный файл не изменяется, посторонние привязки не
переносятся, существующий целевой инвентарь никогда не перезаписывается. После
этого панель строится только из `/config/nikas_house`.

Если приватный inventory временно отсутствует или повреждён, интеграция всё
равно сохраняет принадлежащий ей маршрут и показывает fail-closed состояние
«Нет данных». Успешная первая проверка источников не является условием
существования панели. Кнопка Header «Обновить» вызывает только read-only сервис
`nikas_house.refresh`, не перезагружает страницу и сохраняет вкладку, прокрутку
и масштаб.

## Установка тестовой ветки

До принятия PR каталог `custom_components/nikas_house` можно скопировать из
ветки проверки в `/config/custom_components/nikas_house`. Затем требуется полная
перезагрузка Home Assistant и добавление интеграции **NikaS House** через UI.
Проверочный адрес: `/dashboard-house-v13/home`.

`/dashboard-house-v12/home`, старые YAML-маршруты и исходный репозиторий должны
оставаться установленными на всём этапе приёмки.

## Локальная проверка

```bash
python -m pip install -e '.[test]'
./scripts/build_frontend_bundles.sh
python -m generator validate .
python scripts/check_nikas_ui_standard.py
python -m pytest -q
python -m compileall -q generator custom_components/nikas_house tests
node --check custom_components/nikas_house/frontend/nikas-house-hero.js
node --input-type=module --check < custom_components/nikas_house/frontend/nikas-house-overview.js
node --check custom_components/nikas_house/frontend/nikas-ui.js
node --check custom_components/nikas_house/frontend/dist/nikas-house-overview.js
node scripts/check_house_ui_v22.mjs
```

Pull request дополнительно запускает Hassfest, HACS validation, проверку
детерминированной сборки и smoke-тесты холодной регистрации frontend.

Все проверки объединены в `repository-checks.yml` и запускаются при push в любую
ветку, pull request и вручную. Итоговая проверка `validate` успешна только после
успешного завершения всех трёх задач: `repository-checks`, `hacs` и `hassfest`.
Ошибка, пропуск или отмена любой из них не засчитываются как успех. Это проверка
кода и упаковки; приёмка панели в Home Assistant и на телефоне выполняется отдельно.

Ветка `main` защищена: слияние разрешено только после успешного агрегирующего
статуса `validate`.
