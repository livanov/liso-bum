import type { LinkError } from '../net/link.ts';

export const LINK_ERRORS: Record<LinkError, string> = {
  'code-not-found': 'Няма стая с този код. Всеки път кодът е нов: поискай сегашния и провери дали другото устройство още чака.',
  'no-direct-path': 'Устройствата не успяха да се свържат директно. Провери дали са в една и съща Wi-Fi мрежа и дали не е мрежа за гости.',
  'pairing-unavailable': 'Няма връзка със сървъра за свързване. Провери интернета и опитай пак.',
};
