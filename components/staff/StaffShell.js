'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { supabase, LOGIN_DOMAIN, displayLogin, avatarUrl } from '../../lib/supabase';
import Logo from '../Logo';
import Icon from '../Icon';
import DriverApp from './DriverApp';
import ChangePassword from './ChangePassword';
import InstallApp, { useServiceWorker } from './InstallApp';
import { RoleProvider, canView, roleLabel } from './Role';

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    // Cho phép gõ tên đăng nhập (VD "trang") thay cho email
    const id = email.trim().toLowerCase();
    const loginEmail = id.includes('@') ? id : `${id}@${LOGIN_DOMAIN}`;
    const { error } = await supabase.auth.signInWithPassword({ email: loginEmail, password });
    setBusy(false);
    if (error) setErr(error.status === 400 || error.status === 401 ? 'Tên đăng nhập hoặc mật khẩu không đúng.' : 'Không kết nối được máy chủ. Vui lòng thử lại.');
  }

  return (
    <div className="login-wrap">
      <form className="login-card form" onSubmit={onSubmit}>
        <Logo />
        <h1 style={{ fontSize: '1.5rem', marginTop: 14 }}>Đăng nhập nhân viên</h1>
        <div className="field">
          <label htmlFor="l-email">Tên đăng nhập</label>
          <input id="l-email" type="text" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="VD: trang (hoặc email)" />
        </div>
        <div className="field">
          <label htmlFor="l-pass">Mật khẩu</label>
          <input id="l-pass" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn btn-primary btn-lg" disabled={busy}>{busy ? 'Đang đăng nhập...' : 'Đăng nhập'}</button>
        <p className="muted small">Khu vực dành riêng cho nhân viên. Liên hệ quản lý nếu cần tài khoản.</p>
        <InstallApp />
      </form>
    </div>
  );
}

export default function StaffShell({ children }) {
  const [session, setSession] = useState(undefined); // undefined = đang kiểm tra
  useServiceWorker();
  const pathname = usePathname() || '';

  useEffect(() => {
    if (!supabase) {
      setSession(null);
      return;
    }
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  // Vai trò của tài khoản: undefined = đang kiểm tra, null = chưa được phân quyền
  const [role, setRole] = useState(undefined);
  const userId = session?.user?.id;
  useEffect(() => {
    if (!userId) {
      setRole(undefined);
      return;
    }
    supabase
      .from('staff_roles')
      .select('role, driver_name')
      .eq('user_id', userId)
      .maybeSingle()
      .then(({ data, error }) => {
        // Chưa chạy driver-role.sql (chưa có bảng) -> giữ cách cũ: mọi tài khoản là văn phòng
        if (error) setRole({ role: 'staff' });
        else setRole(data || null);
      });
  }, [userId]);

  if (!supabase) {
    return (
      <div className="login-wrap">
        <div className="login-card notice">
          <h1 style={{ fontSize: '1.4rem' }}>Chưa cấu hình cơ sở dữ liệu</h1>
          <p>
            Cần đặt <code>NEXT_PUBLIC_SUPABASE_URL</code> và <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>.
            Xem hướng dẫn trong README.
          </p>
        </div>
      </div>
    );
  }
  if (session === undefined) return <div className="login-wrap"><p className="muted">Đang tải...</p></div>;
  if (!session) return <Login />;
  if (role === undefined) return <div className="login-wrap"><p className="muted">Đang tải...</p></div>;

  if (role === null) {
    return (
      <div className="login-wrap">
        <div className="login-card notice">
          <h1 style={{ fontSize: '1.4rem' }}>Tài khoản chưa được phân quyền</h1>
          <p>Tài khoản <strong>{displayLogin(session.user.email)}</strong> chưa được cấp quyền. Vui lòng báo văn phòng phân quyền ở mục Tài khoản.</p>
          <button className="btn btn-outline" onClick={() => supabase.auth.signOut()}>Đăng xuất</button>
        </div>
      </div>
    );
  }

  if (role.role === 'driver') {
    return <DriverApp driverName={role.driver_name} email={session.user.email} onLogout={() => supabase.auth.signOut()} />;
  }

  const r = role.role;
  return (
    <RoleProvider role={r} userId={userId}>
      <AdminLayout role={r} userId={userId} pathname={pathname} email={session.user.email} login={displayLogin(session.user.email)} onLogout={() => supabase.auth.signOut()}>
        {canView(r, pathname) ? children : (
          <div className="card">
            <h1 style={{ fontSize: '1.4rem' }}>Bạn không có quyền truy cập mục này</h1>
            <p className="muted">Vai trò hiện tại: <strong>{roleLabel[r]}</strong>. Liên hệ Quản trị nếu cần thêm quyền.</p>
            <Link href="/nhan-vien/" className="btn btn-primary">Về Tổng quan</Link>
          </div>
        )}
      </AdminLayout>
    </RoleProvider>
  );
}

const sections = [
  {
    title: 'Quản trị',
    icon: 'shield',
    links: [
      { href: '/nhan-vien/dieu-hanh/', label: 'Bảng điều hành', icon: 'chart' },
      { href: '/nhan-vien/canh-bao/', label: 'Trung tâm cảnh báo', icon: 'bell' },
      { href: '/nhan-vien/ngan-sach/', label: 'Kế hoạch & ngân sách', icon: 'calc' },
      { href: '/nhan-vien/kiem-soat/', label: 'Kiểm soát nội bộ', icon: 'shield' },
    ],
  },
  {
    title: 'Điều phối',
    icon: 'truck',
    links: [
      { href: '/nhan-vien/', label: 'Tổng quan', icon: 'grid' },
      { href: '/nhan-vien/don-hang/', label: 'Đơn hàng', icon: 'route' },
      { href: '/nhan-vien/ke-hoach/', label: 'Kế hoạch chạy xe', icon: 'calendar' },
      { href: '/nhan-vien/chuyen-xe/', label: 'Chuyến xe', icon: 'clock' },
      { href: '/nhan-vien/dinh-vi/', label: 'Định vị xe', icon: 'pin' },
      { href: '/nhan-vien/han-xe/', label: 'Hồ sơ xe', icon: 'alert' },
    ],
  },
  {
    title: 'Tài chính',
    icon: 'bank',
    links: [
      { href: '/nhan-vien/thu-tien/', label: 'Thu tiền', icon: 'money' },
      { href: '/nhan-vien/chi-tien/', label: 'Chi tiền', icon: 'out' },
      { href: '/nhan-vien/ngan-hang/', label: 'Giao dịch ngân hàng', icon: 'bank' },
      { href: '/nhan-vien/lai-lo/', label: 'Lãi lỗ theo xe', icon: 'price' },
      { href: '/nhan-vien/doi-chieu-dau/', label: 'Đối chiếu dầu', icon: 'check' },
      { href: '/nhan-vien/doi-chieu-cau-duong/', label: 'Đối chiếu cầu đường', icon: 'route' },
    ],
  },
  {
    title: 'Dữ liệu',
    icon: 'doc',
    links: [
      { href: '/nhan-vien/khach-hang/', label: 'Khách hàng', icon: 'users' },
      { href: '/nhan-vien/xe/', label: 'Danh sách xe', icon: 'truck' },
      { href: '/nhan-vien/lai-xe/', label: 'Lái xe', icon: 'wheel' },
      { href: '/nhan-vien/cham-cong/', label: 'Chấm công & lương', icon: 'calendar' },
    ],
  },
  {
    title: 'Hệ thống',
    icon: 'key',
    links: [{ href: '/nhan-vien/tai-khoan/', label: 'Tài khoản', icon: 'key' }],
  },
];

// Bố cục quản trị: menu cố định bên trái (máy tính), thu gọn thành nút ☰ (điện thoại)
// Giao diện Sáng / Tối do người dùng chọn, nhớ trên máy này
const THEME_KEY = 'tn-cms-theme';
function useTheme() {
  const [theme, setTheme] = useState('light');
  useEffect(() => {
    try { if (localStorage.getItem(THEME_KEY) === 'dark') setTheme('dark'); } catch {}
  }, []);
  useEffect(() => {
    const el = document.documentElement;
    if (theme === 'dark') el.setAttribute('data-theme', 'dark');
    else el.removeAttribute('data-theme');
    try { localStorage.setItem(THEME_KEY, theme); } catch {}
    return () => el.removeAttribute('data-theme'); // ra khỏi CMS (đăng xuất) thì về giao diện thường
  }, [theme]);
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))];
}

function AdminLayout({ role, userId, pathname, email, login, onLogout, children }) {
  const [open, setOpen] = useState(false);
  // Họ tên + ảnh đại diện hiện ở cuối menu (tải riêng, lỗi thì vẫn dùng tên đăng nhập)
  const [me, setMe] = useState(null);
  useEffect(() => {
    if (!userId) return;
    const loadMe = () => supabase.from('staff_roles').select('full_name, avatar_path').eq('user_id', userId).maybeSingle()
      .then(({ data, error }) => setMe(error ? null : data));
    loadMe();
    window.addEventListener('profile-updated', loadMe);
    return () => window.removeEventListener('profile-updated', loadMe);
  }, [userId]);
  const shownName = me?.full_name || login;
  const myAvatar = avatarUrl(me?.avatar_path);
  const [pwOpen, setPwOpen] = useState(false);
  const [theme, toggleTheme] = useTheme();
  const isActive = (h) => (h === '/nhan-vien/' ? pathname.replace(/\/$/, '') === '/nhan-vien' : pathname.startsWith(h));
  const visible = sections
    .map((s) => ({ ...s, links: s.links.filter((l) => canView(role, l.href)) }))
    .filter((s) => s.links.length);
  const current = sections.flatMap((s) => s.links).find((l) => isActive(l.href));
  // Menu thu gọn theo nhóm: mỗi lúc mở một nhóm; khi chuyển trang thì mở nhóm chứa trang đó
  const currentGroup = visible.find((s) => s.links.some((l) => isActive(l.href)))?.title || '';
  const [openGroup, setOpenGroup] = useState(currentGroup);
  useEffect(() => { if (currentGroup) setOpenGroup(currentGroup); }, [currentGroup]);

  // Đóng menu khi chuyển trang hoặc bấm Esc
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className="admin">
      <aside id="admin-side" className={`side ${open ? 'open' : ''}`} aria-label="Menu quản trị">
        <div className="side-brand">
          <Link href="/nhan-vien/" aria-label="Tổng quan"><Logo light /></Link>
          <button className="side-close" onClick={() => setOpen(false)} aria-label="Đóng menu"><Icon name="close" size={22} /></button>
        </div>
        <nav className="side-nav">
          {visible.map((s) => {
            const isOpen = openGroup === s.title;
            const id = `side-sub-${s.icon}`;
            return (
              <div className={`side-group ${isOpen ? 'is-open' : ''}`} key={s.title}>
                <button
                  type="button"
                  className={`side-link side-head ${s.title === currentGroup ? 'has-active' : ''}`}
                  aria-expanded={isOpen}
                  aria-controls={id}
                  onClick={() => setOpenGroup(isOpen ? '' : s.title)}
                >
                  <Icon name={s.icon} size={20} />
                  <span>{s.title}</span>
                  <span className="side-chev" aria-hidden="true" />
                </button>
                {isOpen && (
                  <div className="side-sub" id={id}>
                    {s.links.map((l) => (
                      <Link
                        key={l.href}
                        href={l.href}
                        className={`side-link ${isActive(l.href) ? 'active' : ''}`}
                        aria-current={isActive(l.href) ? 'page' : undefined}
                      >
                        <Icon name={l.icon} size={18} />
                        <span>{l.label}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
        <div className="side-foot">
          <a className="side-link" href="/" target="_blank" rel="noopener noreferrer">
            <Icon name="external" size={20} /><span>Xem website</span>
          </a>
          <Link href="/nhan-vien/ca-nhan/" className={`side-user side-user-link ${isActive('/nhan-vien/ca-nhan/') ? 'active' : ''}`} title="Thông tin cá nhân">
            <span className="side-avatar" aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {myAvatar ? <img src={myAvatar} alt="" /> : (shownName[0] || '?').toUpperCase()}
            </span>
            <span className="side-login">{shownName}<small className="side-role">{roleLabel[role]} · Thông tin cá nhân</small></span>
          </Link>
          <button type="button" className="side-link side-theme" onClick={() => setPwOpen(true)}>
            <Icon name="key" size={20} /><span>Đổi mật khẩu</span>
          </button>
          <button
            type="button"
            className="side-link side-theme"
            role="switch"
            aria-checked={theme === 'dark'}
            onClick={toggleTheme}
            title="Bật / tắt giao diện tối"
          >
            <Icon name="moon" size={20} />
            <span>Dark mode</span>
            <span className={`theme-switch ${theme === 'dark' ? 'on' : ''}`} aria-hidden="true"><span /></span>
          </button>
          <button className="side-link side-logout" onClick={onLogout}>
            <Icon name="logout" size={20} /><span>Đăng xuất</span>
          </button>
        </div>
      </aside>
      {open && <div className="side-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />}

      <div className="admin-main">
        <header className="admin-top">
          <button className="admin-burger" onClick={() => setOpen(true)} aria-label="Mở menu" aria-expanded={open} aria-controls="admin-side">
            <Icon name="menu" size={22} />
          </button>
          <span className="admin-top-title">{current?.label || 'Nhân viên'}</span>
        </header>
        <main className="admin-content">{children}</main>
        {pwOpen && <ChangePassword email={email} onClose={() => setPwOpen(false)} />}
      </div>
    </div>
  );
}
