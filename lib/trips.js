// Ghép đơn hàng với GPS Vietmap để ra số liệu từng chuyến: giờ bắt đầu / kết thúc, km có hàng, km rỗng, thời gian chờ.
// Điểm trả lấy theo VỊ TRÍ ĐIỆN THOẠI lúc lái xe chụp biên bản giao nhận (bảng delivery_photos, cột lat / lng).
// Điểm lấy hàng không có toạ độ: là MỌI lần dừng trên PICKUP_MIN_SEC sau khi xe đã xong mọi chuyến trước
// (rời điểm trả cuối của chuyến trước, hoặc rời bãi xe với chuyến đầu ngày) và trước khi đến điểm trả đầu của đơn (1 hoặc nhiều điểm).
// Chuyến đầu ngày không có lần dừng nào như vậy: coi như hàng xếp lên xe từ đêm, điểm lấy hàng là chỗ xe đỗ qua đêm.
// Hơn MAX_AUTO_PICKUPS lần dừng, hoặc có lần dừng rơi vào giờ trưa: báo Cần kiểm tra để văn phòng chọn lại (lựa chọn được giữ khi tính lại).
// Không thấy điểm lấy hàng thì đơn bị đánh dấu thiếu và không tính giờ bắt đầu, km có hàng, km rỗng, chờ kho.
import { vnTime, trackKm } from './vietmap';

// Bãi xe của công ty (VinFast An Khánh 3S, Hoài Đức, Hà Nội)
export const DEPOT = { lat: 21.0116094, lng: 105.7300777, name: 'Bãi xe An Khánh' };
export const NEAR_M = 500;              // ảnh chụp / lần dừng cách nhau dưới mức này thì coi là cùng một chỗ
export const PICKUP_MIN_SEC = 15 * 60;  // dừng TRÊN 15 phút mới coi là lấy hàng
export const MATCH_SLACK_MS = 15 * 60000; // ảnh chụp sớm / muộn hơn lần dừng tối đa 15 phút
export const OPTION_MIN_SEC = 5 * 60;   // lần dừng từ 5 phút được đưa vào danh sách để văn phòng chọn
export const MAX_AUTO_PICKUPS = 2;      // hơn 2 điểm lấy hàng tự nhận thì báo cần kiểm tra
export const LUNCH = [11 * 60, 13 * 60 + 30]; // giờ trưa (phút trong ngày): lần dừng chạm khoảng này thì báo cần kiểm tra

const meters = (a, b) => {
  const k = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * k) / 2) ** 2
    + Math.cos(a.lat * k) * Math.cos(b.lat * k) * Math.sin(((b.lng - a.lng) * k) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
};
const stopPos = (s) => ({ lat: s.y, lng: s.x });
const nearDepot = (s) => meters(stopPos(s), DEPOT) <= NEAR_M;

// Km chạy trong khoảng [a, b] (ms) theo các điểm hành trình
function kmBetween(track, a, b) {
  if (a == null || b == null || b <= a) return 0;
  return trackKm(track.filter((p) => p.ms >= a && p.ms <= b));
}

// Các điểm trả của một đơn có vị trí: ảnh biên bản đầu tiên có GPS của từng điểm (đơn 1 điểm: stop_id rỗng)
export function deliveryPoints(order) {
  const first = {};
  (order.delivery_photos || [])
    .filter((p) => p.kind === 'bien_ban' && p.lat != null && p.lng != null)
    .forEach((p) => {
      const k = p.stop_id || '';
      const t = Date.parse(p.taken_at || p.created_at);
      if (!first[k] || t < first[k].ms) first[k] = { key: k, lat: p.lat, lng: p.lng, ms: t };
    });
  return Object.values(first).sort((a, b) => a.ms - b.ms);
}
export const pointCount = (order) => (order.order_type === 'multi' ? (order.order_stops || []).length : 1);

/**
 * Tính các chuyến của MỘT xe trong MỘT ngày.
 * orders: đơn của xe trong ngày (kèm delivery_photos, order_stops); stops: lần dừng Vietmap (đã mergeStops);
 * history: điểm hành trình Vietmap { t, x, y, v };
 * pins: điểm lấy hàng văn phòng đã chọn { [order_id]: { points: [{ kind: 'stop' | 'overnight', at (ms) }], by } }.
 * Trả về mảng dòng để ghi vào bảng order_trips.
 */
export function computeDay({ plate, day, orders, stops, history, pins }) {
  const track = history.map((p) => ({ ...p, ms: vnTime(p.t) })).sort((a, b) => a.ms - b.ms);
  const st = stops.map((s) => ({ ...s, a: vnTime(s.from), b: vnTime(s.to) })).sort((x, y) => x.a - y.a);

  // Điểm trả -> lần dừng của xe tại đó (giờ đến, giờ đi, thời gian chờ)
  const legs = orders.map((o) => {
    const pts = deliveryPoints(o).map((p) => {
      const s = st.find((x) => p.ms >= x.a - MATCH_SLACK_MS && p.ms <= x.b + MATCH_SLACK_MS && meters(stopPos(x), p) <= NEAR_M);
      return s ? { ...p, arrive: s.a, leave: s.b, wait: s.seconds } : { ...p, arrive: p.ms, leave: p.ms, wait: null };
    }).sort((a, b) => a.arrive - b.arrive);
    return { o, pts, missing: pointCount(o) - pts.length };
  });

  const out = [];
  const base = (o) => ({ order_id: o.id, plate, ship_date: day });
  const ready = legs.filter((l) => l.pts.length).sort((a, b) => a.pts[0].arrive - b.pts[0].arrive);
  legs.filter((l) => !l.pts.length).forEach(({ o }) => out.push({
    ...base(o), points: 0, note: 'Chưa có vị trí lúc chụp biên bản giao hàng',
  }));
  if (!ready.length) return out;

  // Mốc xuất phát của chuyến đầu: lúc rời bãi xe (lần dừng ở bãi cuối cùng trước điểm trả đầu), không có thì điểm GPS đầu ngày
  const firstArrive = ready[0].pts[0].arrive;
  const depotLeave = st.filter((s) => nearDepot(s) && s.b <= firstArrive).pop();
  let prevLeave = depotLeave ? depotLeave.b : track.find((p) => p.v > 0)?.ms ?? track[0]?.ms ?? null;
  const startNote = depotLeave ? '' : 'Không thấy xe rời bãi trong ngày; km rỗng tính từ điểm GPS đầu tiên. ';
  const noPos = legs.length - ready.length;

  // Chỗ xe đỗ qua đêm: lần dừng bắt đầu trước 3 giờ sáng và kết thúc trước điểm trả đầu (hàng có thể đã xếp từ đêm)
  const dayStart = Date.parse(`${day}T00:00:00+07:00`);
  const night = st.filter((s) => s.a <= dayStart + 3 * 3600000 && s.b <= firstArrive).pop() || null;

  ready.forEach((l, i) => {
    const firstPt = l.pts[0];
    const last = l.pts[l.pts.length - 1];
    const inWindow = (s) => prevLeave != null && s.a >= prevLeave && s.b <= firstPt.arrive;
    // Lấy hàng tự động: MỌI lần dừng trên 15 phút sau khi xong chuyến trước, trước điểm trả đầu (không tính dừng ở bãi xe):
    // một chuyến có thể lấy hàng ở 1 hoặc nhiều điểm.
    // Ngày có đơn chưa có vị trí giao thì không biết xe xong chuyến trước lúc nào: không đoán.
    const cand = noPos ? [] : st.filter((s) => inWindow(s) && s.seconds > PICKUP_MIN_SEC && !nearDepot(s));
    // Các lựa chọn để văn phòng chọn lại: mọi lần dừng từ 5 phút trong khoảng đó, và chỗ đỗ qua đêm với chuyến đầu ngày
    const options = st.filter((s) => inWindow(s) && s.seconds >= OPTION_MIN_SEC).slice(0, 30).map((s) => pointOf(s, 'stop'));
    if (i === 0 && night) options.unshift(pointOf(night, 'overnight'));

    let note = i === 0 ? startNote : '';
    let picks = [];
    let manual = false;
    const pin = pins?.[l.o.id];
    if (pin?.points?.length) {
      // Văn phòng đã chọn: giữ nguyên khi tính lại, trừ khi lần dừng đó không còn trong dữ liệu GPS
      const hits = pin.points.map((x) => (x.kind === 'overnight'
        ? (i === 0 && night ? { ...night, kind: 'overnight' } : null)
        : (() => { const h = st.find((s) => Math.abs(s.a - x.at) <= 120000); return h && { ...h, kind: 'stop' }; })()));
      if (hits.every(Boolean)) {
        picks = hits;
        manual = true;
        note += `Điểm lấy hàng do ${pin.by || 'văn phòng'} chọn. `;
      } else note += 'Điểm lấy hàng văn phòng đã chọn không còn trong dữ liệu GPS; đã tính lại tự động. ';
    }
    if (!picks.length && cand.length) picks = cand.map((s) => ({ ...s, kind: 'stop' }));
    else if (!picks.length && !noPos && i === 0 && night) {
      // Không có lần dừng nào trên 15 phút trước điểm trả đầu: coi như hàng đã xếp từ đêm, xe nổ máy là đi giao
      picks = [{ ...night, kind: 'overnight' }];
      note += 'Không có lần dừng nào trên 15 phút trước điểm trả đầu: coi như hàng đã xếp lên xe từ đêm, giờ bắt đầu là lúc xe rời chỗ đỗ. ';
    }
    picks.sort((a, b) => a.a - b.a);
    const first = picks[0] || null;
    const realStops = picks.filter((x) => x.kind === 'stop');
    const lunch = realStops.filter(lunchTime);
    const review = !!first && !manual && (lunch.length > 0 || realStops.length > MAX_AUTO_PICKUPS);
    if (!first) {
      note += noPos
        ? `Thiếu điểm lấy hàng: xe này có ${noPos} đơn khác cùng ngày chưa có vị trí lúc chụp biên bản, nên chưa biết xe xong chuyến trước lúc nào. Chưa tính giờ bắt đầu, km có hàng, km rỗng và chờ kho. `
        : 'Thiếu điểm lấy hàng: không thấy lần xe dừng trên 15 phút sau khi xong chuyến trước, nên chưa tính giờ bắt đầu, km có hàng, km rỗng và chờ kho. ';
    } else if (review) {
      if (lunch.length) note += `Cần kiểm tra: lần dừng ${lunch.map((x) => `${hm(x.a)}–${hm(x.b)}`).join(', ')} rơi vào giờ trưa, có thể là lái xe nghỉ ăn trưa. `;
      if (realStops.length > MAX_AUTO_PICKUPS) note += `Cần kiểm tra: có ${realStops.length} lần dừng trên 15 phút trước điểm trả đầu. `;
      note += 'Bấm nút sửa ở cột Lấy hàng để chọn đúng điểm lấy hàng. ';
    }
    if (l.missing > 0) note += `Còn ${l.missing} điểm trả chưa có vị trí. `;
    // Bắt đầu chuyến: lúc xe rời điểm lấy hàng đầu tiên (từ đó xe đã có hàng)
    const start = first ? first.b : null;
    const waits = l.pts.map((p) => p.wait).filter((w) => w != null);
    const row = {
      ...base(l.o),
      start_at: start ? new Date(start).toISOString() : null,
      end_at: new Date(last.arrive).toISOString(),
      loaded_km: first ? round1(kmBetween(track, start, last.arrive)) : null,
      // Hàng xếp từ đêm: xe chở hàng ngay từ chỗ đỗ nên không có km rỗng trước chuyến
      empty_km: first ? (first.kind === 'overnight' ? 0 : round1(kmBetween(track, prevLeave, first.a))) : null,
      return_km: null,
      // Chờ kho = tổng thời gian dừng ở các điểm lấy hàng (hàng xếp từ đêm: không biết xe chờ bao lâu)
      pickup_wait_sec: realStops.length ? Math.round(realStops.reduce((a, x) => a + x.seconds, 0)) : null,
      pickups: picks.map((x) => pointOf(x, x.kind)),
      pickup_manual: manual,
      pickup_set_by: manual ? pin.by || null : null,
      pickup_review: review,
      pickup_options: options,
      drops: l.pts.map((p) => ({ key: p.key, arrive: new Date(p.arrive).toISOString(), leave: new Date(p.leave).toISOString(), sec: p.wait == null ? null : Math.round(p.wait) })),
      delivery_wait_sec: waits.length ? Math.round(waits.reduce((a, b) => a + b, 0)) : null,
      points: l.pts.length,
      note: note.trim().slice(0, 300) || null,
    };
    // Chuyến cuối ngày: quãng từ điểm trả cuối về bãi xe (km rỗng)
    if (i === ready.length - 1) {
      const home = st.find((s) => nearDepot(s) && s.a >= last.leave);
      if (home) row.return_km = round1(kmBetween(track, last.leave, home.a));
      else row.note = `${row.note ? `${row.note} ` : ''}Chưa thấy xe về bãi.`;
    }
    out.push(row);
    prevLeave = last.leave;
  });
  return out;
}

const hm = (ms) => new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms));
const vnMin = (ms) => Math.floor(((ms + 7 * 3600000) % 86400000) / 60000);
const lunchTime = (s) => vnMin(s.a) < LUNCH[1] && vnMin(s.b) > LUNCH[0] && s.b - s.a < 12 * 3600000;
// Một lần dừng ghi vào order_trips (điểm lấy hàng đã chọn, hoặc lựa chọn trong hộp Chọn điểm lấy hàng)
const pointOf = (s, kind) => ({
  kind, from: new Date(s.a).toISOString(), to: new Date(s.b).toISOString(), sec: Math.round(s.seconds || (s.b - s.a) / 1000),
  address: String(s.address || '').slice(0, 160), lat: s.y, lng: s.x, depot: nearDepot(s), lunch: kind === 'stop' && lunchTime(s),
});
const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;

// Ngày đã chạy xong để tính: ngày đã qua, hoặc mọi đơn của xe trong ngày đều Hoàn thành
export function dayReady(day, orders, today) {
  return day < today || orders.every((o) => o.status === 'done');
}
