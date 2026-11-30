// Trạm "soát lỗi code" (chạy bằng `npm run lint`, và chạy tự động trước khi deploy).
// Quy ước: chỉ LỖI (error) mới chặn deploy; GÓP Ý (warning) chỉ ghi lại để sửa dần.
import { FlatCompat } from '@eslint/eslintrc';
import security from 'eslint-plugin-security';
import globals from 'globals';

const compat = new FlatCompat({ baseDirectory: import.meta.dirname });

export default [
  { ignores: ['.next/**', 'out/**', 'node_modules/**', 'public/**', 'supabase/functions/**'] },
  ...compat.extends('next/core-web-vitals'),
  security.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      // Dùng biến / hàm chưa khai báo (gõ sai tên…) là lỗi thật: trang sẽ hỏng khi chạy tới dòng đó.
      'no-undef': 'error',
      // Chữ tiếng Việt có dấu nháy " ' trong JSX là bình thường, chỉ là kiểu viết, không phải lỗi.
      'react/no-unescaped-entities': 'off',
      // Báo nhầm rất nhiều với code kiểu obj[key] thông thường; không giúp tìm lỗi thật.
      'security/detect-object-injection': 'off',
    },
  },
];
