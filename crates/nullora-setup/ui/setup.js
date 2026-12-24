import { fx } from './js/fx.js';
import { documentMarkup } from './js/markdown.js';
import { mountParticles, trackButtonLight, updateStepTrack } from './js/motion.js';
import { refreshPalette, Stage } from './js/stage.js';

const text = {
  ru: {
    lang: 'Язык',
    theme: 'Тема',
    systemTheme: 'Как в Windows',
    darkTheme: 'Тёмная',
    lightTheme: 'Светлая',
    license: 'Лицензия GNU GPL',
    privacy: 'Конфиденциальность',
    documentLoading: 'Открываем документ…',
    documentMissing: 'Документ не удалось открыть. Текст входит в комплект программы.',
    installTitle: 'Установка Nullora',
    updateTitle: 'Обновление Nullora',
    uninstallTitle: 'Удаление Nullora',
    installText: 'Установим приложение и службу Windows. Защиту можно включить после настройки.',
    updateText: 'Обновим приложение и службу. Настройки, журнал и применённые правила сохранятся.',
    uninstallText: 'Удалим приложение, службу и правила Nullora из Windows. По умолчанию настройки и журнал сохранятся.',
    stepFormat: 'Шаг {current} из {total} · {step}',
    stepWelcome: 'Начало',
    stepLicense: 'Лицензия',
    stepOptions: 'Параметры',
    stepReview: 'Подтверждение',
    stepWorking: 'Выполнение',
    stepDone: 'Готово',
    licenseTitle: 'Лицензия и предупреждение',
    licenseText: 'Код Nullora доступен по GNU GPL версии 3 или более поздней (GPL-3.0-or-later). Сетевые ограничения могут прервать связь при обрыве VPN. Сохраните работу перед продолжением.',
    agreement: 'Я прочитал предупреждение и хочу продолжить.',
    installOptions: 'Параметры установки',
    updateOptions: 'Параметры обновления',
    uninstallOptions: 'Параметры удаления',
    optionsText: 'Проверьте папку приложения. Здесь можно добавить ярлык и включить запуск вместе с Windows.',
    removeOptionsText: 'Выберите, нужно ли удалить настройки защиты и журнал. Оформление окна хранится отдельно в вашем профиле Windows.',
    location: 'Папка приложения',
    desktop: 'Добавить ярлык на рабочий стол',
    purge: 'Удалить настройки защиты и журнал',
    shortcut: 'Ярлык на рабочем столе',
    shortcutOn: 'Создать',
    shortcutOff: 'Без ярлыка',
    startup: 'Запускать Nullora вместе с Windows',
    startupDetail: 'После входа в Windows значок появится в области уведомлений. Выбор можно изменить в настройках Nullora.',
    startupSummary: 'Запуск вместе с Windows',
    versionSummary: 'Версия Nullora',
    motion: 'Анимации установщика',
    motionAdaptive: 'Автоматически',
    motionMax: 'Максимум',
    motionBalanced: 'Средний уровень',
    motionMinimal: 'Минимум',
    motionStatic: 'Выключены',
    updateKeeps: 'Настройки защиты, пузыри и журнал сохранятся.',
    startupOn: 'Включён',
    startupOff: 'Выключен',
    startupWarning: 'Windows не удалось сохранить автозапуск. Вы можете изменить его в настройках Nullora.',
    startupRemoveWarning: 'Windows не удалось убрать Nullora из автозапуска.',
    history: 'Настройки защиты и журнал',
    keepData: 'Сохранить',
    removeData: 'Удалить',
    installReview: 'Всё готово к установке',
    updateReview: 'Подтвердите обновление',
    uninstallReview: 'Подтвердите удаление',
    reviewText: 'Проверьте выбранные параметры. После подтверждения Windows может запросить права администратора.',
    next: 'Дальше',
    back: 'Назад',
    install: 'Установить',
    update: 'Обновить',
    uninstall: 'Удалить',
    cancel: 'Отмена',
    close: 'Закрыть',
    open: 'Открыть Nullora',
    waitingInstall: 'Установка Nullora',
    waitingUpdate: 'Обновление Nullora',
    waitingUninstall: 'Удаление Nullora',
    waiting: 'Оставьте это окно открытым до сообщения о завершении.',
    permission: 'Ожидаем разрешение Windows.',
    applying: 'Применяем выбранные параметры.',
    doneInstall: 'Nullora установлена',
    doneUpdate: 'Nullora обновлена',
    doneUninstall: 'Nullora удалена',
    doneInstallText: 'Откройте Nullora, чтобы настроить защиту и проверить VPN.',
    doneUpdateText: 'Обновление готово. Вы можете открыть Nullora.',
    doneUninstallText: 'Служба и правила Nullora удалены.',
    runtime: 'Для открытия Nullora установите Microsoft Edge WebView2 Runtime.',
    package: 'Пакет неполный или повреждён. Запустите установщик из готовой сборки.',
    layout: 'Не удалось определить системные папки Windows.',
    elevation: 'Windows не запустила операцию с правами администратора.',
    cancelled: 'Запрос прав администратора отменён. Можно повторить.',
    busy: 'Дождитесь завершения другой операции Nullora.',
    consent: 'Откройте шаг «Лицензия» и подтвердите, что хотите продолжить.',
    prepare: 'Не удалось подготовить файлы для установки.',
    stop: 'Не удалось остановить службу Nullora.',
    files: 'Не удалось записать или удалить файлы Nullora.',
    data: 'Не удалось подготовить папку настроек.',
    service: 'Не удалось изменить состояние службы Nullora.',
    register: 'Не удалось обновить список установленных приложений Windows.',
    links: 'Не удалось обновить ярлыки Nullora.',
    installedRegister: 'Файлы установлены, служба запущена. Не удалось завершить регистрацию в списке приложений Windows. Повторите установку этим же установщиком. Удалять файлы вручную не нужно.',
    installedLinks: 'Файлы установлены, служба запущена. Не все ярлыки готовы. Повторите установку этим же установщиком или откройте Nullora.exe из папки приложения.',
    retry: 'Повторить установку',
    rules: 'Не удалось снять правила Nullora. Повторите удаление.',
    internal: 'Windows прервала операцию. Попробуйте ещё раз.',
    openError: 'Не удалось открыть Nullora. Попробуйте запустить её из меню «Пуск».',
    closeError: 'Не удалось закрыть установщик. Попробуйте снова.',
  },
  en: {
    lang: 'Language',
    theme: 'Theme',
    systemTheme: 'Use Windows theme',
    darkTheme: 'Dark',
    lightTheme: 'Light',
    license: 'GNU GPL license',
    privacy: 'Privacy policy',
    documentLoading: 'Opening the document…',
    documentMissing: 'Could not open this document. The distribution includes the text.',
    installTitle: 'Install Nullora',
    updateTitle: 'Update Nullora',
    uninstallTitle: 'Uninstall Nullora',
    installText: 'Set up the app and its Windows service. You can turn on protection after configuration.',
    updateText: 'Update the app and the service. Your settings, history and applied rules will be kept.',
    uninstallText: 'Remove the app, its service and its Windows rules. Your settings and history are kept by default.',
    stepFormat: 'Step {current} of {total} · {step}',
    stepWelcome: 'Welcome',
    stepLicense: 'License',
    stepOptions: 'Options',
    stepReview: 'Confirmation',
    stepWorking: 'Working',
    stepDone: 'Done',
    licenseTitle: 'License and network warning',
    licenseText: 'Nullora code is available under GNU GPL version 3 or later (GPL-3.0-or-later). Network restrictions can interrupt connectivity if the VPN disconnects. Save your work before continuing.',
    agreement: 'I have read the warning and want to continue.',
    installOptions: 'Installation options',
    updateOptions: 'Update options',
    uninstallOptions: 'Removal options',
    optionsText: 'Check the application folder. You can add a shortcut and choose whether Nullora starts with Windows.',
    removeOptionsText: 'Choose whether to remove protection settings and history. Window preferences are stored separately in your Windows profile.',
    location: 'Application folder',
    desktop: 'Add a desktop shortcut',
    purge: 'Remove protection settings and history',
    shortcut: 'Desktop shortcut',
    shortcutOn: 'Create a shortcut',
    shortcutOff: 'No shortcut',
    startup: 'Start Nullora with Windows',
    startupDetail: 'The icon appears in the notification area after you sign in. You can change this in Nullora Settings.',
    startupSummary: 'Start with Windows',
    versionSummary: 'Nullora version',
    motion: 'Setup animations',
    motionAdaptive: 'Automatic',
    motionMax: 'Maximum',
    motionBalanced: 'Balanced',
    motionMinimal: 'Minimal',
    motionStatic: 'Off',
    updateKeeps: 'Your protection settings, bubbles and journal will be kept.',
    startupOn: 'On',
    startupOff: 'Off',
    startupWarning: 'Windows could not save the startup setting. You can change it in Nullora Settings.',
    startupRemoveWarning: 'Windows could not remove Nullora from startup.',
    history: 'Protection settings and history',
    keepData: 'Keep',
    removeData: 'Remove',
    installReview: 'Ready to install',
    updateReview: 'Confirm the update',
    uninstallReview: 'Confirm removal',
    reviewText: 'Review your choices. Windows may ask for administrator permission after you confirm.',
    next: 'Next',
    back: 'Back',
    install: 'Install',
    update: 'Update',
    uninstall: 'Uninstall',
    cancel: 'Cancel',
    close: 'Close',
    open: 'Open Nullora',
    waitingInstall: 'Installing Nullora',
    waitingUpdate: 'Updating Nullora',
    waitingUninstall: 'Uninstalling Nullora',
    waiting: 'Keep this window open until the operation finishes.',
    permission: 'Waiting for Windows permission.',
    applying: 'Applying your choices.',
    doneInstall: 'Nullora is installed',
    doneUpdate: 'Nullora is up to date',
    doneUninstall: 'Nullora was uninstalled',
    doneInstallText: 'Open Nullora to configure protection and check your VPN.',
    doneUpdateText: 'The update is complete. You can open Nullora now.',
    doneUninstallText: 'The Nullora service and Windows rules were removed.',
    runtime: 'Install the Microsoft Edge WebView2 Runtime to open Nullora.',
    package: 'The package is incomplete or damaged. Run setup from a release build.',
    layout: 'The Windows system folders could not be located.',
    elevation: 'Windows could not start the operation with administrator privileges.',
    cancelled: 'The administrator prompt was dismissed. You can try again.',
    busy: 'Wait for the other Nullora operation to finish.',
    consent: 'Go to the License step and confirm that you want to continue.',
    prepare: 'Could not prepare the setup files.',
    stop: 'Could not stop the Nullora service.',
    files: 'Could not write or remove the Nullora files.',
    data: 'Could not prepare the settings folder.',
    service: 'Could not change the Nullora service state.',
    register: 'Could not update the Windows installed apps list.',
    links: 'Could not update the Nullora shortcuts.',
    installedRegister: 'The files were installed and the service started. Windows app registration did not finish. Retry with this installer; there is no need to delete any files.',
    installedLinks: 'The files were installed and the service started. Some shortcuts could not be updated. Retry with this installer or open Nullora.exe from the application folder.',
    retry: 'Retry installation',
    rules: 'Could not remove the Nullora rules. Try uninstalling again.',
    internal: 'Windows interrupted the operation. Please try again.',
    openError: 'Could not open Nullora. Try launching it from the Start menu.',
    closeError: 'Could not close the setup window. Please try again.',
  },
};

const byId = (id) => document.getElementById(id);
const language = byId('language');
const themeChoice = byId('setup-theme');
const motionChoice = byId('setup-motion');
const heading = byId('heading');
const description = byId('description');
const choice = byId('choice');
const startup = byId('startup');
const accepted = byId('accepted');
const stepTrack = byId('step-track');
const content = document.querySelector('.content');
const cancel = byId('cancel');
const back = byId('back');
const action = byId('action');
const error = byId('error');
const documentDialog = byId('document-dialog');
const documentButtons = [...byId('legal-links').querySelectorAll('button')];
const documents = { license: 'LICENSE', privacy: 'PRIVACY.md' };
const tauri = window.__TAURI__?.core;
const systemTheme = matchMedia('(prefers-color-scheme: light)');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
fx.init('adaptive', window.__TAURI__?.window?.getCurrentWindow?.());
trackButtonLight();
const background = mountParticles(byId('setup-background'));
const syncBackground = () => background.setActive(fx.tier() >= 2 && fx.active() && !reducedMotion.matches);
fx.on(syncBackground);
syncBackground();
const logo = new Stage(byId('brand-motion'), { variant: 'hero', intro: true });

let info;
let screen = 'Welcome';
let reason = '';
let started = false;
let startupSaved = true;
let languageChanged = false;
let leaving = false;
let opened = false;

const isRemoving = () => info?.mode === 'uninstall';
const steps = () => isRemoving()
  ? ['Welcome', 'Options', 'Review', 'Working', 'Done']
  : ['Welcome', 'License', 'Options', 'Review', 'Working', 'Done'];

function theme() {
  document.documentElement.dataset.theme = themeChoice.value === 'system'
    ? systemTheme.matches ? 'light' : 'dark'
    : themeChoice.value;
  refreshPalette();
}

function motion() {
  fx.setMode(reducedMotion.matches ? 'static' : motionChoice.value);
  syncBackground();
}

function render() {
  const words = text[language.value];
  const removing = isRemoving();
  const updating = !removing && Boolean(info?.installed);
  const operation = removing ? 'uninstall' : updating ? 'update' : 'install';
  const operationName = operation[0].toUpperCase() + operation.slice(1);
  const working = screen === 'Working';
  const done = screen === 'Done';
  const review = screen === 'Review';
  const license = screen === 'License';
  const options = screen === 'Options';
  const plan = steps();
  const index = plan.indexOf(screen);
  logo.set({ id: reason ? 'error' : working ? 'checking' : 'active' });
  document.documentElement.lang = language.value;
  content.dataset.step = screen.toLowerCase();
  language.setAttribute('aria-label', words.lang);
  language.disabled = working || leaving;
  themeChoice.setAttribute('aria-label', words.theme);
  for (const option of themeChoice.options) option.textContent = words[`${option.value}Theme`];
  for (const option of motionChoice.options) {
    option.textContent = words[`motion${option.value[0].toUpperCase()}${option.value.slice(1)}`];
  }
  byId('step-label').textContent = words.stepFormat
    .replace('{current}', index + 1).replace('{total}', plan.length).replace('{step}', words['step' + screen]);
  updateStepTrack(stepTrack, plan.length, index);
  heading.textContent = words[operation + 'Title'];
  description.textContent = words[operation + 'Text'];
  byId('version').textContent = info?.version ?? '';
  byId('location-label').textContent = words.location;
  byId('location').textContent = info?.path ?? '';
  byId('version-summary-label').textContent = words.versionSummary;
  byId('version-summary-label').hidden = removing || !review;
  byId('version-summary').hidden = removing || !review;
  byId('version-summary').textContent = updating && info.installed_version
    ? `${info.installed_version} → ${info.version}` : info?.version ?? '';
  byId('motion-label').textContent = words.motion;
  byId('motion-configuration').hidden = removing || !options;
  byId('motion-summary-label').textContent = words.motion;
  byId('motion-summary-label').hidden = removing || !review;
  byId('motion-summary').hidden = removing || !review;
  byId('motion-summary').textContent = reducedMotion.matches ? words.motionStatic : motionChoice.selectedOptions[0].textContent;
  byId('update-keeps-settings').textContent = words.updateKeeps;
  byId('update-keeps-settings').hidden = !updating || !review;
  byId('choice-label').textContent = words[removing ? 'purge' : 'desktop'];
  byId('details').hidden = !options && !review;
  byId('configuration').hidden = !options;
  byId('choice-summary-label').textContent = words[removing ? 'history' : 'shortcut'];
  byId('choice-summary').textContent = words[removing
    ? (choice.checked ? 'removeData' : 'keepData')
    : (choice.checked ? 'shortcutOn' : 'shortcutOff')];
  byId('choice-summary-label').hidden = !review;
  byId('choice-summary').hidden = !review;
  byId('startup-configuration').hidden = removing || !options;
  byId('startup-label').textContent = words.startup;
  byId('startup-detail').hidden = removing || !options;
  byId('startup-detail').textContent = words.startupDetail;
  byId('startup-summary-label').hidden = removing || !review;
  byId('startup-summary-label').textContent = words.startupSummary;
  byId('startup-summary').hidden = removing || !review;
  byId('startup-summary').textContent = words[startup.checked ? 'startupOn' : 'startupOff'];
  byId('startup-warning').hidden = !done || startupSaved;
  byId('startup-warning').textContent = words[removing ? 'startupRemoveWarning' : 'startupWarning'];
  byId('working').hidden = !working;
  byId('status').textContent = working ? words[started ? 'applying' : 'permission'] : '';
  byId('agreement').hidden = !license;
  byId('agreement-label').textContent = words.agreement;
  const runtime = byId('runtime');
  runtime.textContent = words.runtime;
  runtime.hidden = removing || !info || info.webview2 || (!review && !done);
  error.textContent = words[reason] ?? '';
  error.hidden = !reason;
  cancel.textContent = words[done ? 'close' : 'cancel'];
  cancel.disabled = working || leaving;
  back.textContent = words.back;
  back.disabled = leaving;
  back.hidden = index === 0 || working || done;
  const partialInstall = review && (reason === 'installedRegister' || reason === 'installedLinks');
  action.textContent = words[partialInstall ? 'retry' : review ? operation : done ? 'open' : 'next'];
  action.disabled = !info?.package_valid || (license && !accepted.checked) || working || leaving || opened;
  action.hidden = working || (done && (removing || !info.webview2 || opened));
  documentButtons.forEach((button) => { button.textContent = words[button.dataset.document]; });
  byId('legal-links').hidden = removing || (screen !== 'Welcome' && !license);

  if (license) {
    heading.textContent = words.licenseTitle;
    description.textContent = words.licenseText;
  } else if (options) {
    heading.textContent = words[operation + 'Options'];
    description.textContent = words[removing ? 'removeOptionsText' : 'optionsText'];
  } else if (review) {
    heading.textContent = words[operation + 'Review'];
    description.textContent = words.reviewText;
  } else if (working) {
    heading.textContent = words['waiting' + operationName];
    description.textContent = words.waiting;
  } else if (done) {
    heading.textContent = words['done' + operationName];
    description.textContent = words['done' + operationName + 'Text'];
  }
}

function show(step) {
  const plan = steps();
  const direction = plan.indexOf(step) < plan.indexOf(screen) ? -1 : 1;
  screen = step;
  render();
  content.scrollTop = 0;
  heading.focus({ preventScroll: true });
  content.getAnimations().forEach((animation) => animation.cancel());
  if (fx.tier() > 0 && !reducedMotion.matches) {
    content.animate([{ opacity: .3, transform: `translateY(${direction * 8}px)` }, { opacity: 1, transform: 'none' }], {
      duration: 320,
      easing: 'cubic-bezier(.2,.8,.2,1)',
    });
  }
}

async function finish(openApp = false) {
  if (leaving || screen === 'Working' || (openApp && opened)) return;
  leaving = true;
  reason = '';
  render();
  try {
    if (openApp) {
      await tauri.invoke('open_installed');
      opened = true;
    }
    await tauri.invoke('close_setup');
  } catch {
    // A close failure must not invite a second launch of an app that is already open.
    reason = openApp && !opened ? 'openError' : 'closeError';
    leaving = false;
    render();
  }
}

async function showDocument(key) {
  const file = documents[key];
  const lang = language.value;
  const words = text[lang];
  const content = byId('document-content');
  documentDialog.dataset.file = file;
  byId('document-heading').textContent = words[key];
  byId('document-close').textContent = words.close;
  content.textContent = words.documentLoading;
  documentDialog.showModal();
  try {
    const response = await fetch(`legal/${file}`);
    if (!response.ok) throw new Error('Document unavailable');
    const source = await response.text();
    if (documentDialog.open && documentDialog.dataset.file === file && language.value === lang) {
      content.innerHTML = documentMarkup(file, source, lang);
      content.scrollTop = 0;
    }
  } catch {
    if (documentDialog.open && documentDialog.dataset.file === file && language.value === lang) {
      content.textContent = words.documentMissing;
    }
  }
}

for (const button of documentButtons) {
  button.addEventListener('click', () => showDocument(button.dataset.document));
}
cancel.addEventListener('click', () => finish());
accepted.addEventListener('change', render);
back.addEventListener('click', () => {
  if (back.hidden || leaving) return;
  reason = '';
  const plan = steps();
  show(plan[plan.indexOf(screen) - 1]);
});
language.addEventListener('change', () => {
  languageChanged = true;
  render();
});
themeChoice.addEventListener('change', theme);
motionChoice.addEventListener('change', () => {
  motion();
  if (fx.tier() >= 2) logo.pulse();
});
reducedMotion.addEventListener('change', () => {
  motion();
  render();
});
systemTheme.addEventListener('change', theme);
action.addEventListener('click', async () => {
  if (action.disabled || leaving || screen === 'Working') return;
  if (screen === 'Done') {
    if (!action.hidden) await finish(true);
    return;
  }
  reason = '';
  if (screen !== 'Review') {
    const plan = steps();
    show(plan[plan.indexOf(screen) + 1]);
    return;
  }
  if (!isRemoving() && !accepted.checked) {
    show('License');
    return;
  }
  started = false;
  show('Working');
  try {
    const onStarted = new tauri.Channel(() => {
      if (screen !== 'Working') return;
      started = true;
      byId('status').textContent = text[language.value].applying;
    });
    const outcome = await tauri.invoke('run_setup', {
      options: {
        russian: language.value === 'ru',
        checked: choice.checked,
        accepted: accepted.checked,
        startup: startup.checked,
      },
      onStarted,
    });
    startupSaved = outcome.startup_saved;
    show('Done');
    logo.pulse();
  } catch (failure) {
    reason = typeof failure === 'string' && Object.hasOwn(text.en, failure) ? failure : 'internal';
    show(reason === 'consent' ? 'License' : 'Review');
  }
});

theme();
motion();
render();
try {
  info = await tauri.invoke('setup_info');
  if (!languageChanged) language.value = info.russian ? 'ru' : 'en';
  choice.checked = info.mode === 'install' ? info.desktop_link : info.purge === true;
  startup.checked = info.mode === 'install' && info.startup === true;
  if (!info.package_valid) reason = 'package';
} catch (failure) {
  reason = failure === 'layout' ? 'layout' : 'internal';
}
render();
