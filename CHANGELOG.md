## Repository audit maintenance — 2026-10-17

- Remove the Home Assistant-owned PyYAML requirement from the integration manifest; retain project test/build dependencies.
- Product/UI versions and equipment commands are unchanged; target-device acceptance remains separate.

# Changelog

## Unreleased

- Capture both main and child devices using the supported device collection API. Legacy mapping registries remain supported.
- Preserve `parent_device_id` in v2 snapshots and resolve a child's effective `area_id` from its parent when no explicit area is set. Entity area overrides remain unchanged.
- Extend both snapshot schema copies with the optional parent relation. Update snapshot producers and validators together; older strict validators do not accept this new optional field.
- Add regression coverage for child topology, inherited and overridden areas, missing parents, deterministic snapshots, and legacy HA registries.

## 0.1.5-beta011 · UI 1.0.3-beta010

- Добавлены вкладки «Обзор», «Помещения», «Телеметрия», «Статистика» и «Настройки». В компактной шапке показывается версия UI, обе версии доступны в настройках.
- Карточки сводки, защиты, камер и инфраструктуры получают заливку на всю площадь по состоянию. Погода и дата имеют бледно-голубой фон.
- Таблички окон, ворот и входной двери показывают закрытие, открытие и отсутствие данных текстом и цветом.

## 0.1.5-beta010 · UI 1.0.3-beta009

- Для «Дом сейчас» применены тёплые поверхности, белые карточки и жёлтая подсветка активной вкладки по образцу «Отопления».
- При ширине панели от 940 CSS px четыре вкладки располагаются в шапке, сохраняют высоту 44 px и равномерно распределяют доступную ширину. На узком экране вкладки высотой 52 px располагаются внизу.
- Карточки поверх фотографии и метки окон, ворот и входной двери используют общий стиль. Подписи ресурсов показывают состояния текстом и цветом.

## 0.1.5-beta009 · UI 1.0.3-beta008

- В заголовке видны полные версии панели и установленной интеграции.
- Заголовок и кнопка обновления оформлены по актуальной редакции NikaS UI v2.2.

## 0.1.5-beta008 · UI 1.0.3-beta007

- Плашка «Отопление» зелёная при штатной работе, оранжевая при давлении теплоносителя ниже 1,6 бар, красная при ошибке любого котла и серая при неполных данных без подтверждённого отклонения.
- Красное пламя показывает активный котёл, серое — ожидание или неизвестную активность. Подпись и доступное описание уточняют состояние.
- Добавлены необязательные привязки диагностики. Для действующего инвентаря ZONT источники подбираются по уже проверенным привязкам котлов и ГВС.

## 0.1.5-beta007 · UI 1.0.3-beta006

- Плитка «Климат» открывает термоголовки на вкладке «Зоны» панели «Отопление».

## 0.1.5-beta006 · UI 1.0.3-beta005

- Переходы с заголовка, плиток и нижнего меню работают сразу после загрузки панели. Модуль навигации включён в её основной пакет.

## 0.1.5-beta005

- Добавлена загрузка приватного инвентаря из настроек NikaS House с предпросмотром, резервной копией и перезагрузкой интеграции.

## 0.1.5-beta004 · UI 1.0.3-beta004

- Сводка дверей и окон использует отдельные группы физических контактов всего дома и ведёт в соответствующие списки.
- Стрелка обновления чёрная в светлой и белая в тёмной теме.
- Плитки электросети, интернета и отопления получили подписи состояния. Камеры показывают доступность сущностей в HA.
- На узком и низком экране карточки сводки и схема больше не перекрываются.
- Библиотека JSON Schema загружается в фоновой проверке источников.

## 0.1.5-beta003 · UI 1.0.3-beta003

- Плитка «Вода» читает давление питьевой линии из проверенной привязки.
- Сводка показывает количество недоступных источников и состояние «Нет данных».
- Тринадцатая климатическая роль допускает отсутствие привязки в проверенном инвентаре.

## 0.1.5-beta002 · UI 1.0.3-beta002

- Give the transformed canvas and content wrapper definite viewport-relative heights.
- Add Chromium/WebKit geometry checks across the five standard viewport sizes.
- WebKit previously sized the scene beyond the work viewport; physical iPhone acceptance remains required for the reported blank screen.

## 0.1.5-beta001 · UI 1.0.3-beta001

- Исправлена пустая рабочая область при сбое или гонке frontend-инициализации.
- Beta-версия использует явную prerelease-нумерацию для интеграции и интерфейса.


## 0.1.4 · UI 1.0.3

The House title is a keyboard-accessible button that opens `/home/overview`. Navigation no longer saves a source panel as a return destination.

## 0.1.3 — 2026-09-09

- Панель и локальный валидатор переведены на NikaS UI Standard 2.2 и
  Navigation Contract 1.2; канонические документы синхронизированы.
- Оболочка привязана к фактическому `ha-panel`, Header и Bottom Tab Bar получили
  канонические строки 60/64 px, а иконки нижнего меню уменьшены до 26 px.
- Добавлен capture-phase boundary guard против pull-to-refresh и внешней
  прокрутки Home Assistant на краях рабочей области.
- Кнопка «Обновить» больше не перезагружает браузер: она вызывает read-only
  `nikas_house.refresh`, блокирует дубли, выдерживает минимум 900 мс и показывает
  результат 1400 мс.
- При отсутствующем или повреждённом приватном inventory маршрут House остаётся
  зарегистрированным с явным состоянием «Нет данных» вместо ложной нормы.
- Интерфейс обновлён до UI v1.0.2; интеграция — до 0.1.3. Политика публикации
  House через `main`, без GitHub Releases, сохранена.

## 0.1.2 — 2026-09-08

- Карточка «Вода» на панели House теперь открывает автономный маршрут
  `/dashboard-water`, принадлежащий `ha-water-accounting`.
- Маршрут Water добавлен в безопасный межпанельный hand-off без переноса кода
  панели в House.
- Интерфейс обновлён до UI v1.0.1; идентификаторы кэша изменённых frontend-
  модулей обновлены.

## 0.1.1

- Повторно опубликована утверждённая локальная иконка `NikaS House` через
  версионированное обновление HACS.
- Домены, маршруты, сущности и интерфейс UI v1.0.0 не изменены.

## 0.1.0

- Выделена панель «Дом» из `ha-contract-generated-ui` `0.38.2` на коммите
  `f5bff8145eef20475cf3e3f9f470e94d564b72fc` без изменения утверждённой
  визуальной композиции и логики состояний.
- Добавлена автономная интеграция `nikas_house` и параллельный маршрут
  `/dashboard-house-v13/home` с интерфейсом `UI v1.0.0`.
- Изолированы статические пути, frontend cache keys, web components, ключ
  bootstrap-навигации и локальное состояние масштаба от версии v12.
- Сохранены фиксированные Header и нижнее меню, точечное обновление телеметрии,
  pinch-to-zoom и сброс масштаба двойным касанием двумя пальцами.
- Маршруты LIDER, Keenetic, ZONT, Access и Rooms сверены по репозиториям их
  владельцев; ворота и точки доступа направлены в `/dashboard-access-v1/home`.
- Добавлен одноразовый безопасный перенос только проверенных House-привязок в
  собственный приватный runtime-каталог без изменения исходного инвентаря.
- Добавлены HACS, Hassfest, Python, JavaScript, deterministic-build и
  cold-registration проверки. Публикация выполняется через `main`, без Releases.
