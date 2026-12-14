import type { Strings } from './en';

/** Russian plural: 1 звук, 2 звука, 5 звуков, 21 звук. */
export function pluralRu(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

const sounds = (n: number) => `${n} ${pluralRu(n, 'звук', 'звука', 'звуков')}`;

export const ru: Strings = {
  greeting: {
    morning: 'Доброе утро',
    afternoon: 'Добрый день',
    evening: 'Добрый вечер',
    night: 'Доброй ночи',
  },
  mixer: {
    subtitle: 'Смешивайте звуки в свою атмосферу.',
    all: 'Все',
    hint: 'Нажмите, чтобы включить · проведите вбок для громкости',
    limit: (max) => `Не больше ${max} звуков одновременно`,
    openLibrary: 'Миксы',
  },
  categories: {
    rain: 'Дождь',
    fire: 'Огонь',
    water: 'Вода',
    wind: 'Ветер',
    nature: 'Природа',
    city: 'Город',
    noise: 'Шум',
  },
  sounds: {
    rain: 'Дождь',
    'rain-heavy': 'Ливень',
    'rain-umbrella': 'Под зонтом',
    thunderstorm: 'Гроза',
    thunder: 'Гром',
    'thunder-crack': 'Раскат грома',
    fireplace: 'Камин',
    bonfire: 'Костёр',
    campfire: 'Походный костёр',
    magma: 'Магма',
    volcano: 'Вулкан',
    sea: 'Море',
    beach: 'Пляж',
    river: 'Река',
    wind: 'Ветер',
    'wind-cold': 'Холодный ветер',
    forest: 'Лес',
    night: 'Ночь',
    birds: 'Птицы',
    owl: 'Сова',
    cat: 'Мурлыканье',
    dog: 'Собака',
    city: 'Город',
    park: 'Парк',
    clock: 'Часы',
    'white-noise': 'Белый шум',
    'pink-noise': 'Розовый шум',
    'brown-noise': 'Коричневый шум',
  },
  dock: {
    sounds,
    paused: 'Пауза',
    playing: 'Играет',
    edited: 'изменён',
    sleepIn: (time) => `Сон через ${time}`,
    openMix: 'Открыть текущий микс',
    play: 'Играть',
    pause: 'Пауза',
    timer: 'Таймер сна',
  },
  nowPlaying: {
    title: 'Текущий микс',
    master: 'Общая громкость',
    namePlaceholder: 'Название микса',
    save: 'Сохранить',
    saved: 'Сохранено в ваши миксы',
    share: 'Поделиться',
    clear: 'Очистить',
    remove: (sound) => `Убрать: ${sound}`,
    volumeOf: (sound) => `Громкость: ${sound}`,
    empty: 'Пока ничего не играет. Нажмите на звук, чтобы начать.',
  },
  timer: {
    title: 'Таймер сна',
    subtitle: 'В конце звук мягко затихнет.',
    option: (minutes) =>
      minutes % 60 === 0
        ? `${minutes / 60} ${pluralRu(minutes / 60, 'час', 'часа', 'часов')}`
        : `${minutes} мин`,
    remaining: 'Осталось',
    off: 'Выключить таймер',
  },
  library: {
    title: 'Миксы',
    yours: 'Ваши миксы',
    curated: 'Подборки',
    empty: 'Сохраните микс в плеере, и он появится здесь.',
    deleted: 'Микс удалён',
    undo: 'Вернуть',
    share: 'Поделиться',
    delete: 'Удалить',
    back: 'Назад',
  },
  presets: {
    'rainy-night': { name: 'Дождливая ночь', description: 'Дождь по крыше и далёкий гром' },
    'cabin-fire': { name: 'Домик у камина', description: 'Потрескивает огонь, за окном моросит' },
    'deep-focus': { name: 'Глубокий фокус', description: 'Коричневый шум, смягчённый дождём' },
    'sea-breeze': { name: 'Морской бриз', description: 'Волны, ветер и птицы вдалеке' },
    'forest-walk': { name: 'Прогулка в лесу', description: 'Пение птиц над ручьём' },
    'city-rain': { name: 'Дождь в городе', description: 'Мокрые улицы и далёкий шум машин' },
    'campfire-stars': { name: 'Под звёздами', description: 'Костёр, сверчки и сова' },
    'tent-storm': { name: 'Палатка в грозу', description: 'Ливень и гром снаружи, а внутри сухо' },
  },
  shared: {
    title: 'Микс по ссылке',
    untitled: 'Микс без названия',
    play: 'Слушать',
    save: 'Сохранить себе',
    saved: 'Сохранено',
    invalid: 'В этой ссылке нет микса, который приложение может воспроизвести.',
    skipped: (n) =>
      `${sounds(n)} из ссылки ${pluralRu(n, 'недоступен', 'недоступны', 'недоступны')}.`,
    home: 'К звукам',
    message: (name, url) => `${name} — атмосфера в re:noise\n${url}`,
  },
  notFound: {
    title: 'Здесь ничего нет',
    home: 'К звукам',
  },
  a11y: {
    on: 'включено',
    off: 'выключено',
    volume: (percent) => `громкость ${percent}%`,
    increase: 'Громче',
    decrease: 'Тише',
  },
};
