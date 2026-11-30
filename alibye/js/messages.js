// Ready-to-send messages. Template-based for v1 (no LLM): deterministic, instant, free.

const LINE_NAMES = {
  BL: ['Bannan line', '板南線'], R: ['Tamsui-Xinyi line', '淡水信義線'], G: ['Songshan-Xindian line', '松山新店線'],
  O: ['Zhonghe-Xinlu line', '中和新蘆線'], BR: ['Wenhu line', '文湖線'], Y: ['Circular line', '環狀線'],
  A: ['Airport MRT', '機場捷運'], V: ['Danhai LRT', '淡海輕軌'], LB: ['Ankeng LRT', '安坑輕軌'],
};
const lineName = (inc, i) => {
  const ids = inc.extra?.lineNames || [];
  return ids.length ? ids.map((l) => (LINE_NAMES[l] || [l, l])[i]).join(i ? '、' : ' / ') : i ? '捷運' : 'the MRT';
};

const CORE = {
  metro_stop: (x) => [`the ${lineName(x, 0)} was suspended (${x.title})`, `${lineName(x, 1)}停駛（${x.title}）`],
  metro_abnormal: (x) => [`the ${lineName(x, 0)} is running with delays (${x.title})`, `${lineName(x, 1)}營運異常（${x.title}）`],
  tra_alert: (x) => [`TRA trains are disrupted (${x.title})`, `台鐵${x.title}`],
  bus_detour: (x) => [`my bus was rerouted (${x.title})`, `公車改道（${x.title}）`],
  road_accident: (x) => [`there's an accident on ${x.place}`, `${x.place}發生事故`],
  road_works_blocking: (x) => [`road works are blocking lanes on ${x.place}`, `${x.place}施工佔用車道`],
  road_works: (x) => [`there are road works on ${x.place}`, `${x.place}在施工`],
  road_emergency: (x) => [`there are emergency road repairs on ${x.place}`, `${x.place}緊急搶修`],
  congestion: (x) => [`traffic is jammed on ${x.place}`, `${x.place}大塞車`],
  traffic_control: (x) => [`there's traffic control on ${x.place}`, `${x.place}交通管制`],
  road_closure: (x) => [`roads are closed around ${x.place} (${x.title})`, `${x.place}道路封閉（${x.title}）`],
  road_weather: (x) => [`weather is causing trouble on ${x.place}`, `${x.place}因天候影響交通`],
  road_disaster: (x) => [`a disaster closed part of ${x.place}`, `${x.place}發生災害`],
  road_other: (x) => [`there's an incident on ${x.place}`, `${x.place}有突發狀況`],
  typhoon: (x) => [`there's a typhoon warning in effect (${x.title})`, `颱風警報發布中（${x.title}）`],
  rain_warning: (x) => [`a heavy-rain warning is in effect for ${x.place}`, `${x.place}${x.title}發布中`],
  thunderstorm: (x) => [`there's a thunderstorm warning for ${x.place}`, `${x.place}大雷雨特報`],
  wind_warning: (x) => [`there's a strong-wind warning for ${x.place}`, `${x.place}陸上強風特報`],
  fog: (x) => [`there's dense fog around ${x.place}`, `${x.place}濃霧特報`],
  cold: (x) => [`it's freezing out (cold advisory for ${x.place})`, `${x.place}低溫特報，冷到不行`],
  heat: (x) => [`it's dangerously hot (heat advisory for ${x.place})`, `${x.place}高溫特報`],
  earthquake: (x) => [`there was an earthquake (${x.title})`, `剛剛地震（${x.title}）`],
  civil_alert: (x) => [`there's an official alert for ${x.place} (${x.title})`, `${x.place}${x.title}警戒`],
  heavy_rain_obs: (x) => [`it's pouring: ${x.extra.mm1h} mm in the last hour at ${x.place}`, `${x.place}一小時下了${x.extra.mm1h}毫米的大雨`],
  rain_obs: (x) => [`it started raining (${x.extra.mm1h} mm in the last hour near ${x.place})`, `${x.place}附近下雨了（過去一小時${x.extra.mm1h}毫米）`],
  youbike_empty: (x) => [`there were no YouBikes at ${x.place}, so I had to walk`, `${x.place}一台YouBike都沒有，只好用走的`],
  youbike_full: (x) => [`every YouBike dock at ${x.place} was full, so I had to find another station`, `${x.place}的YouBike車位全滿，只好去找別站還車`],
  city_notice: (x) => [`there's a traffic notice: ${x.title}`, `交通局公告：${x.title}`],
  white_lie: (x) => [x.en, x.zh],
};

const TONES = {
  apologetic: { en: ['So sorry,', "I'll be there in about {eta} min. Really sorry!"], zh: ['真的很抱歉，', '大概再{eta}分鐘到，抱歉！'] },
  matter: { en: ['Heads up:', 'ETA about {eta} min.'], zh: ['跟你說一下，', '預計{eta}分鐘後到。'] },
  dramatic: { en: ["You won't believe this:", "I'm fighting my way there. ETA {eta} min."], zh: ['你絕對不會相信，', '我正在殺出重圍，{eta}分鐘後到！'] },
  unhinged: { en: ['BREAKING:', 'This delay has been validated against open government data. ETA {eta} min.'], zh: ['最新快報：', '本延誤已通過政府開放資料驗證。預計{eta}分鐘後抵達。'] },
};

export function message(excuse, tone, lang, eta) {
  const cores = excuse.items.map((it) => (CORE[it.inc.kind] || CORE.road_other)(it.inc));
  const t = { ...TONES[tone] };
  if (excuse.tier === 'unbacked' && tone === 'unhinged') {
    t.en = ['BREAKING:', 'No open data covers this one, but I stand by it. ETA {eta} min.'];
    t.zh = ['最新快報：', '這件事沒有開放資料可以佐證，但我堅持。預計{eta}分鐘後抵達。'];
  }
  const en = `${t.en[0]} ${cores.map((c) => c[0]).join(', and ')}. ${t.en[1].replace('{eta}', eta)}`;
  const zh = `${t.zh[0]}${cores.map((c) => c[1]).join('，而且')}。${t.zh[1].replace('{eta}', eta)}`;
  if (lang === 'en') return en;
  if (lang === 'zh') return zh;
  return `${zh}\n\n${en}`;
}

export function headline(excuse) {
  const cores = excuse.items.map((it) => (CORE[it.inc.kind] || CORE.road_other)(it.inc)[0]);
  const s = cores.join(' + ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}
