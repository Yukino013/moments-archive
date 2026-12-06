# 精彩时刻

React + TypeScript 的私人收藏册。支持本机磁盘存储和 Supabase 云端存储；云端模式下，手机与电脑登录同一账号后共用收藏。

## 本机模式

```sh
npm install
npm run dev
```

本机模式通过 Node 服务读写当前收藏路径；默认是项目里的 `data/`。

## 开启云端模式

1. 创建 Supabase 项目。
2. 在 Supabase SQL Editor 执行 `supabase/schema.sql`。它会创建用户档案表、私有附件桶和按用户隔离的 RLS 策略。
3. 在 Supabase Auth 中启用邮箱登录，并将本机地址和正式网站域名加入允许的重定向地址。
4. 复制 `.env.example` 为项目根目录 `.env.local`，填写：
   - `VITE_STORAGE_PROVIDER=supabase`
   - `VITE_SUPABASE_URL`：Supabase 项目 URL
   - `VITE_SUPABASE_ANON_KEY`：项目公开 anon / publishable key。不要填写 service_role 或 secret key。
5. 重启 `npm run dev`，在收藏册创建账号并登录。首次导入本机收藏时，在仍运行本机 API 的这台电脑上，打开“云端存储”并选择“从这台电脑导入本机收藏”。
6. 发布时将 `dist/` 部署到支持 SPA 回退的静态网站托管，并在托管平台配置相同的三个环境变量。Supabase Auth 的 Site URL / Redirect URLs 也要加入正式域名。

收藏条目保存在 Supabase Postgres 的 `moments_archives`；图片、视频和 TXT 文件保存在私有 `moments-media` bucket。RLS 让每个账号只能读取自己的条目与附件。浏览器中不会保存收藏内容；Supabase Auth SDK 会保存登录会话。

## 当前云端接入需要

Supabase 项目还需要由你创建或选择。接下来需要项目 URL 和公开 anon / publishable key；密钥可以放在本机被忽略的 `.env.local`，不要发 service_role key。

## 工程结构

- `src/App.tsx`：收藏目录、筛选与新增。
- `src/MomentDetailPage.tsx`：单条详情、修改和删除。
- `src/storage.ts`：本机 / Supabase 存储适配与迁移。
- `src/cloud/`：Supabase 客户端与登录门禁。
- `src/components/MediaViewer.tsx`：图片和视频预览 / 播放。
- `src/components/StorageNotice.tsx`：存储模式说明、本机路径和收藏迁移。
- `server/providers/local-provider.mjs`：本机磁盘存储提供器。
- `supabase/schema.sql`：云端数据库、私有 bucket 和安全策略。

## GitHub Pages 发布

项目已带有 `.github/workflows/pages.yml`。将代码推送到 GitHub 仓库的 `main` 分支后，在仓库 Settings → Pages 将部署来源设为 GitHub Actions；再在仓库 Settings → Secrets and variables → Actions 添加 `VITE_SUPABASE_URL` 和 `VITE_SUPABASE_ANON_KEY`。之后每次推送都会自动构建并发布网页。仓库的 Actions 页面会显示发布网址。

GitHub Pages 只托管前端静态文件；云端收藏数据和媒体文件由 Supabase 提供。Supabase 的公开 key 放在 Actions secret 中用于构建，数据访问由 SQL 中的 RLS 策略约束。
