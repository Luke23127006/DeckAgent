# Project: DeckAgent

Đọc file này để biết agent đọc tài liệu nào, chạy lệnh nào và tuân theo quy tắc nào khi làm việc trong DeckAgent.

## Tech Stack

- Node.js `^22.19.0 || >=24.0.0` (`engines` trong `package.json`). `start:local` chạy Node 22.19.0.
- pnpm 11.28.5. Luôn gọi qua `corepack pnpm@11.28.5`.
- TypeScript 6.0.3, build bằng `tsc -b`.
- Zod 4.6.7 cho validation tại boundary.
- `node:sqlite` với SQL viết tay.
- OpenCode 1.19.5 làm agent runtime.
- `node:test` cho test. Test mới của `apps/web/` chạy bằng Vitest 5.1.2 với jsdom 31.0.1, Testing Library (`@testing-library/react` 16.3.3, `@testing-library/dom` 10.4.2, `@testing-library/user-event` 14.6.13, `@testing-library/jest-dom` 8.0.0) và MSW 3.0.8.
- oxlint 1.94.0 cho lint, Biome 2.5.15 cho format.
- Express 5.2.1 cho HTTP của Local Host, type từ `@types/express` 5.0.6.
- `busboy` 1.6.0 cho multipart của Local Host. Không dùng `multer`.
- Security headers của Local Host dùng `setSecurityHeaders` trong `apps/host/src/http/app.ts`. Không dùng `helmet`.
- Browser dùng React 19.3.1 (`react-dom` 19.3.1), Vite 8.4.0 (`@vitejs/plugin-react` 6.3.0), React Router 8.5.3 ở declarative mode, TanStack Query 5.108.4, Tailwind CSS 4.3.5 (`@tailwindcss/vite` 4.3.5) với shadcn/ui (`clsx` 2.1.1, `tailwind-merge` 3.7.1, `class-variance-authority` 0.7.1, `lucide-react` 1.81.0, `@radix-ui/react-slot` 1.5.0). Drizzle chưa được chọn.

## Commands

## Router

Mỗi loại quy tắc có một nơi sở hữu; kiến trúc nằm trong [Agent core](docs/architecture/agent-core.md) và [Direct Editing](docs/architecture/direct-edit.md). Mục này chỉ nói khi nào đọc gì và chạy lệnh nào.

| Khi | Đọc / dùng |
| --- | --- |
| Planning or executing merge work, Direct Editing integration, or the V3 UI update | Read [Merge Workstream](docs/active/merge/README.md#owner-provided-context) first. The starting codebase is V2. Direct Editing uses a V1-based branch. Integrate Direct Editing, update to V3, fix defects, then run acceptance checks. Design System implementation is outside scope. |
| Viết hoặc sửa code production | [Code](docs/conventions/code.md), [Project Structure](docs/conventions/project-structure.md). Ưu tiên convention của framework hoặc tool đang dùng; áp dụng convention của project khi framework không quy định |
| Làm hoặc sửa giao diện của `apps/web/` | [Design System](apps/web/DESIGN.md) và [Product](apps/web/PRODUCT.md), cùng mục Style của [Code](docs/conventions/code.md). Chạy `check:ui-style` và `test:ui` (sau `build`, chạy `test:e2e` khi cần kiểm trình duyệt thật) |
| Viết hoặc sửa test | [Testware](docs/conventions/testware.md) |
| Viết hoặc sửa tài liệu trong `docs/` | Giữ ngôn ngữ hiện có của từng file; chạy `node scripts/check-docs.mjs` để kiểm link |
| Cần biết kiến trúc hệ thống | [Agent core](docs/architecture/agent-core.md), [Direct Editing](docs/architecture/direct-edit.md) |
| Viết plan triển khai | Skill `write-implementation-plan` (`.agents/skills/write-implementation-plan/SKILL.md`). Plan đang chạy nằm trong `docs/active/` và bị xóa khi hoàn thành |
| Viết text cho agent đọc | Tiếng Anh: skill `asd-ste100` (`.agents/skills/asd-ste100/SKILL.md`). Tiếng Việt: skill `ste-vi` (`.agents/skills/ste-vi/SKILL.md`) |
| Check báo lỗi | Sửa theo message của rule. Không thêm directive tắt rule, `@ts-expect-error` hoặc comment để lách rule. Nếu check chặn một thay đổi cấu trúc hợp lý, không lách — báo user và đề xuất cập nhật rule/cấu trúc |

## Structural Changes

- **Tự làm (không cần hỏi):** thêm file hoặc thư mục con trong owner/module đã có (ví dụ `apps/host/src/modules/<name>/<subtopic>/`, `apps/web/src/pages/<page>/components/`); thêm domain module mới theo đúng khuôn `apps/host/src/modules/<name>/` khi task yêu cầu domain mới.
- **Dừng và đề xuất với user trước khi tạo hoặc sửa:** thêm top-level layer folder mới trong `apps/host/src/` hoặc `apps/web/src/`, thêm application mới trong `apps/`, thêm package mới trong `packages/`, thay đổi chiều dependency trong [Project Structure](docs/conventions/project-structure.md#dependency-rules), hoặc sửa `.oxlintrc.json` / `scripts/check-boundaries.mjs`.
- Khi đề xuất, nêu ngắn 3 ý: (1) vì sao owner hiện có không chứa được, (2) ranh giới và chiều phụ thuộc của layer/package mới, (3) các file cần cập nhật đồng bộ (`docs/conventions/project-structure.md`, `.oxlintrc.json`, `scripts/check-boundaries.mjs`).

## Kiểm chứng theo thay đổi

## Safety Rules

01. Khi instruction của một Skill khác với rules, constraints hoặc quyết định đã chốt của project, áp dụng quy định của project.
02. Chỉ thực hiện side effect (cài dependency, tạo hoặc sửa file, commit, thay đổi ngoài repository) trong phạm vi task người dùng yêu cầu.
03. Không tạo file Markdown (báo cáo, tóm tắt, plan, ghi chú) khi người dùng không yêu cầu. Kết quả công việc báo cáo trong câu trả lời.

## Responses

Trả lời người dùng bằng tiếng Việt; giữ thuật ngữ chuyên ngành bằng tiếng Anh khi phổ biến hoặc chính xác hơn bản dịch. Tài liệu giữ ngôn ngữ và văn phong hiện có của từng file.

## Lesson Learned & Pitfalls

01. [`LESSONS.md`](LESSONS.md) là Single Source of Truth cho các Lesson Learned đã được người dùng chấp thuận. Không sao chép nội dung bài học vào `AGENTS.md`.
02. Trước khi thực hiện task, đọc các Lesson Learned có Scope liên quan đến task trong `LESSONS.md`. Chỉ áp dụng bài học còn hiệu lực, bỏ qua bài học có `Status: Deprecated`.
03. Lesson Learned chỉ dành cho lỗi trong quá trình làm việc mà nhìn file kết quả không thấy được.
04. Không tự thêm, sửa hoặc xóa Lesson Learned khi người dùng chưa chấp thuận.

## Skills

01. Skills được tạo và chỉnh sửa tại `.agents/skills/`. Chạy `python .agents/scripts/sync_skill_mirrors.py` để đồng bộ một chiều sang `.claude/skills/` và `.codex/skills/`.
