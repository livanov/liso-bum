import { host, join, normalizeCode, type Link, type LinkError } from './net/link.ts';

const TEST_MS = 10_000;
const TICK_MS = 1000 / 60;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = $('status');
const codeInput = $<HTMLInputElement>('code');

const ERRORS: Record<LinkError, string> = {
  'code-not-found': 'Няма стая с този код. Провери буквите и дали другото устройство още чака.',
  'no-direct-path': 'Устройствата не успяха да се свържат директно. Провери дали са в една и съща Wi-Fi мрежа и дали не е мрежа за гости.',
  'pairing-unavailable': 'Няма връзка със сървъра за свързване. Провери интернета и опитай пак.',
};

const ROUTES: Record<string, string> = {
  host: 'директно в домашната мрежа',
  prflx: 'директно',
  srflx: 'директно, през адреса на рутера',
};

type Message = { ping: number } | { pong: number };

const show = (text: string, tone = '') => {
  status.textContent = text;
  status.dataset.tone = tone;
};

async function connect(connecting: Promise<Link>) {
  $('start').hidden = true;
  try {
    const link = await connecting;
    $('room').hidden = true;
    await measure(link);
  } catch (error) {
    show(ERRORS[error as LinkError] ?? String(error), 'bad');
    $('again').hidden = false;
  }
}

async function measure(link: Link) {
  const trips: number[] = [];
  let sent = 0;
  let closed = false;
  link.onClose(() => { closed = true; });
  link.onMessage((raw) => {
    const message = raw as Message;
    if ('ping' in message) link.send({ pong: message.ping });
    else trips.push(performance.now() - message.pong);
  });

  show('Свързани! Измервам 10 секунди, не заключвай екрана…', 'good');
  const started = performance.now();
  await new Promise<void>((done) => {
    const timer = setInterval(() => {
      if (closed || performance.now() - started > TEST_MS) {
        clearInterval(timer);
        done();
      } else {
        link.send({ ping: performance.now() });
        sent++;
      }
    }, TICK_MS);
  });
  await new Promise((done) => setTimeout(done, 1000));
  report(trips, sent, closed ? 'unknown' : await link.route(), closed);
}

function report(trips: number[], sent: number, route: string, closed: boolean) {
  $('again').hidden = false;
  if (!trips.length) return show('Връзката се разпадна, преди да измеря нещо.', 'bad');
  const sorted = [...trips].sort((a, b) => a - b);
  const at = (share: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];
  const worstOneWay = at(0.99) / 2;
  const delayTicks = Math.ceil(worstOneWay / TICK_MS) + 1;
  const smooth = delayTicks <= 6;
  show(closed ? 'Връзката прекъсна по време на теста.' : smooth ? 'Става за игра заедно!' : 'Свързва се, но бави.', smooth && !closed ? 'good' : 'bad');
  const rows: [string, string][] = [
    ['Път', ROUTES[route] ?? route],
    ['Отиване и връщане, обикновено', `${at(0.5).toFixed(0)} ms`],
    ['Отиване и връщане, 99 от 100', `${at(0.99).toFixed(0)} ms`],
    ['Най-бавно', `${sorted[sorted.length - 1].toFixed(0)} ms`],
    ['Получени отговори', `${trips.length} от ${sent}`],
    ['Нужно забавяне в играта', `${(delayTicks * TICK_MS).toFixed(0)} ms`],
  ];
  $('results').replaceChildren(...rows.flatMap(([name, value]) => {
    const term = document.createElement('dt');
    const detail = document.createElement('dd');
    term.textContent = name;
    detail.textContent = value;
    return [term, detail];
  }));
}

$('host').addEventListener('click', () => {
  show('Създавам стая…');
  void connect(host((code) => {
    $('room').hidden = false;
    $('room-code').textContent = code;
    show('Чакам другото устройство…');
  }));
});

$('join').addEventListener('submit', (event) => {
  event.preventDefault();
  const code = normalizeCode(codeInput.value);
  if (code.length < 4) return show('Кодът е от 4 знака.', 'bad');
  show('Свързвам се…');
  void connect(join(code));
});

$('again').addEventListener('click', () => location.reload());
