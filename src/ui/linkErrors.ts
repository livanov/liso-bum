import type { LinkError, LinkFailure } from '../net/link.ts';

export const LINK_ERRORS: Record<LinkError, string> = {
  'code-not-found': 'Няма стая с този код. Всеки път кодът е нов: поискай сегашния и провери дали другото устройство още чака.',
  'no-direct-path': 'Устройствата не успяха да се свържат директно. Провери дали са в една и съща Wi-Fi мрежа и дали не е мрежа за гости.',
  'pairing-unavailable': 'Няма връзка със сървъра за свързване. Провери интернета и опитай пак.',
};

export function explainLinkFailure(error: unknown): string {
  const { reason, detail } = error as Partial<LinkFailure>;
  return reason ? `${LINK_ERRORS[reason]} [${detail}]` : 'Нещо се обърка. Опитай пак.';
}
