// Thu tiền theo từng đơn con (lib/collectionLines.js, docs/spec/thu-tien.md)
import { describe, expect, it } from 'vitest';
import { buildItems, customerLines, preselect, sumPaid } from '../lib/collectionLines';

const A = 'khach-A';
const B = 'khach-B';
// DH0012: đơn nhiều điểm, khách A có 2 đơn con (-1, -3), khách B có 1 đơn con (-2)
const multi = {
  id: 'o12', order_no: 12, order_type: 'multi', pickup: 'Kho Long Biên', ship_date: '2026-11-20',
  order_stops: [
    { id: 's3', customer_id: A, stop_no: 3, address: 'Bắc Ninh', fee: '1500000' },
    { id: 's1', customer_id: A, stop_no: 1, address: 'Hải Dương', fee: '2000000' },
    { id: 's2', customer_id: B, stop_no: 2, address: 'Hưng Yên', fee: '900000' },
  ],
};
// DH0005: đơn 1 điểm của khách A
const single = { id: 'o5', order_no: 5, order_type: 'single', customer_id: A, pickup: 'Kho Long Biên', delivery: 'Hải Phòng', fee: 3000000, ship_date: '2026-11-18' };

describe('customerLines: mỗi đơn con một dòng (R3)', () => {
  it('khách có 2 đơn con trong một đơn thì ra 2 dòng riêng, đúng thứ tự', () => {
    const rows = customerLines([multi], A, []);
    expect(rows.map((r) => r.code)).toEqual(['DH0012-1', 'DH0012-3']);
    expect(rows.map((r) => r.fee)).toEqual([2000000, 1500000]);
    expect(rows[0]).toMatchObject({ key: 's1', id: 'o12', stop_id: 's1', parent: 'DH0012', multi: true, route: 'Kho Long Biên → Hải Dương' });
  });

  it('chỉ lấy đơn con của đúng khách', () => {
    expect(customerLines([multi], B, []).map((r) => r.code)).toEqual(['DH0012-2']);
  });

  it('đơn 1 điểm: một dòng, khoá theo đơn, không có đơn con', () => {
    const [r] = customerLines([single], A, []);
    expect(r).toMatchObject({ key: 'o5', stop_id: null, code: 'DH0005', multi: false, route: 'Kho Long Biên → Hải Phòng', fee: 3000000 });
    expect(customerLines([single], B, [])).toHaveLength(0);
  });

  it('đã thu tính riêng cho từng đơn con, kể cả cùng một khách (R4)', () => {
    const items = [
      { order_id: 'o12', stop_id: 's1', amount: 2000000, collection_id: 'p1' },
      { order_id: 'o12', stop_id: 's3', amount: 500000, collection_id: 'p2' },
    ];
    const [s1, s3] = customerLines([multi], A, items);
    expect(s1).toMatchObject({ paid: 2000000, remaining: 0, debt: 0 });
    expect(s3).toMatchObject({ paid: 500000, remaining: 1000000, debt: 1000000 });
  });

  it('khi sửa phiếu: không tính tiền của chính phiếu đang sửa vào đã thu', () => {
    const items = [
      { order_id: 'o12', stop_id: 's3', amount: 500000, collection_id: 'p2' },
      { order_id: 'o12', stop_id: 's3', amount: 300000, collection_id: 'p3' },
    ];
    const s3 = customerLines([multi], A, items, 'p2').find((r) => r.key === 's3');
    expect(s3).toMatchObject({ paid: 300000, remaining: 1200000 });
  });
});

describe('sumPaid', () => {
  it('cộng theo đơn con, theo đơn và phần không có đơn con', () => {
    const p = sumPaid([
      { order_id: 'o12', stop_id: 's1', amount: '100' },
      { order_id: 'o12', stop_id: 's2', amount: 50 },
      { order_id: 'o5', stop_id: null, amount: 70 },
    ]);
    expect(p.byStop).toEqual({ s1: 100, s2: 50 });
    expect(p.byOrder).toEqual({ o12: 150, o5: 70 });
    expect(p.byOrderOnly).toEqual({ o5: 70 });
  });
});

describe('buildItems: khoản Thu gửi lên database', () => {
  const rows = customerLines([multi, single], A, [{ order_id: 'o12', stop_id: 's3', amount: 500000 }]);

  it('gửi kèm đơn con cho đơn nhiều điểm, không có đơn con cho đơn 1 điểm', () => {
    expect(buildItems(rows, { s3: '1000000', o5: '3000000' })).toEqual({
      items: [
        { order_id: 'o12', stop_id: 's3', amount: 1000000 },
        { order_id: 'o5', stop_id: null, amount: 3000000 },
      ],
    });
  });

  it('báo lỗi theo mã đơn con khi thu vượt số còn thiếu của đơn con đó', () => {
    expect(buildItems(rows, { s3: '1000001' }).error).toBe('Đơn DH0012-3: số tiền thu vượt quá số còn thiếu (1.000.000 đ).');
  });

  it('báo lỗi khi chọn dòng mà chưa nhập tiền', () => {
    expect(buildItems(rows, { s1: '' }).error).toBe('Đơn DH0012-1: vui lòng nhập số tiền thu.');
  });
});

describe('preselect: chọn sẵn khi sửa phiếu', () => {
  it('khớp theo đơn con hoặc theo đơn, bỏ dòng không còn trong danh sách', () => {
    const rows = customerLines([multi, single], A, []);
    expect(preselect(rows, [
      { order_id: 'o12', stop_id: 's3', amount: 400000 },
      { order_id: 'o5', stop_id: null, amount: 100000 },
      { order_id: 'o99', stop_id: null, amount: 1 },
    ])).toEqual({ s3: '400000', o5: '100000' });
  });
});
