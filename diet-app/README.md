# 减脂记录

一句话记饮食和运动，大模型拆成克数和营养，App 自己算总数；碳循环目标、体重趋势、按数据反推的实际消耗。

- 前端：React + TypeScript + Vite
- 托管：Vercel（`api/parse.ts` 是服务端函数，负责调用 Claude）
- 数据和登录：Supabase（邮箱 + 密码，每张表都开了 RLS）

## 部署（大约 20 分钟）

按顺序做，每一步做完再做下一步。

### 1. GitHub：新建仓库

1. 在 GitHub 新建一个仓库，比如 `diet-app`，选 Private。
2. 解压 zip，把 **`diet-app` 文件夹里面的所有内容** 拖进仓库页面上传。
   - 上传后仓库首页应该直接看到 `package.json`、`src`、`api`。如果看到的是一个 `diet-app` 文件夹，说明多套了一层，Vercel 那一步要把 Root Directory 设成 `diet-app`。
   - 以点开头的文件（`.gitignore`、`.env.example`）网页上传时可能被跳过，没关系。

### 2. Supabase：新建项目并建表

1. 在 Supabase 新建一个项目（不要和「今天怎么过」共用）。
2. 左侧 **SQL Editor** → New query → 把 `supabase/schema.sql` 的全部内容粘进去 → Run。看到 Success 就好。
3. **Authentication → Sign In / Providers → Email**：关掉 **Confirm email**，保存。
4. **Project Settings → API**（或 Data API）：复制 **Project URL** 和 **anon public key**，下一步要用。

### 3. Vercel：导入并填环境变量

1. Vercel → Add New → Project → 选刚才的 GitHub 仓库。Framework 会自动识别为 Vite。
2. 展开 **Environment Variables**，填四个：

| 名称 | 值 |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase 的 Project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase 的 anon public key |
| `ANTHROPIC_API_KEY` | Claude Console 里新建的 API key |
| `CLAUDE_MODEL` | `claude-haiku-5-5` |

   `ANTHROPIC_API_KEY` **千万不要**加 `VITE_` 前缀：带这个前缀的变量会被打包进网页，任何人都能看到。

3. Deploy。完成后记下网址，比如 `https://diet-app-xxx.vercel.app`。

### 4. 回到 Supabase 收尾

1. **Authentication → URL Configuration → Site URL**：填上一步的 Vercel 网址。
2. 打开网址，点「第一次用？注册」，用邮箱和密码注册（只注册一次）。
3. 在手机和电脑上用同一个账号登录。
4. **Authentication → Sign In / Providers**：关掉 **Allow new users to sign up**，以后别人打开网址也注册不了。

### 5. 填自己的数据

打开 App 的「设置」页，填自己的年龄、身高、体重和碳循环方案，点保存。代码里的默认值只是通用起步值，你的真实数据只存在自己的数据库里。

### 6. 加到手机主屏幕

iPhone 用 Safari 打开网址 → 分享 → 添加到主屏幕。

### 7. 验收

- [ ] 输入「午饭 一碗牛肉面」，能弹出确认卡片，改克数后热量跟着变
- [ ] 保存后今日面板的圆环和三个罐子有变化
- [ ] 勾「存进我的食物库」后，下次说同样的话会显示「常用」
- [ ] 输入「游泳 45 分钟」能记成运动
- [ ] 记一次体重
- [ ] 手机上记的东西，电脑刷新后能看到

## 换模型

去 Vercel → 项目 → Settings → Environment Variables，把 `CLAUDE_MODEL` 改成 `claude-sonnet-5-5`，然后 Deployments → 最新一次 → Redeploy。不用改代码。

判断标准：每天要手动改好几项、或经常听错（漏掉东西、半碗当一碗），就换 Sonnet；只是偶尔调克数，继续用 Haiku。

## 常见报错

| 看到的提示 | 原因和解决 |
| --- | --- |
| 服务端环境变量没配好 | Vercel 里少填了变量，补上后 Redeploy |
| API key 无效 | `ANTHROPIC_API_KEY` 复制错了，重新建一个 key |
| Console 里的额度用完了 | 去 Claude Console 的 Billing 充值 |
| 模型名不对 | `CLAUDE_MODEL` 拼错了 |
| 邮箱还没验证 | Supabase 里没关 Confirm email |
| 已经关闭了新用户注册 | 正常，直接登录 |
| 页面一直显示演示模式 | 两个 `VITE_SUPABASE_` 变量没填，或填完没有 Redeploy |

## 本地开发（可选）

```bash
npm install
cp .env.example .env.local   # 填上四个变量
npx vercel dev               # 同时跑网页和 /api/parse；只用 npm run dev 的话解析接口不会工作
npm test                     # 营养计算、MET、TDEE 的单元测试
```

不填任何变量直接 `npm run dev` 会进入演示模式：数据只存在浏览器里，不能用一句话解析，但能从食物库手动添加。

## 代码结构

```
api/parse.ts              服务端：校验登录 → 调 Claude（tool use 固定输出格式）→ 清洗结果
supabase/schema.sql       建表 + RLS
src/lib/nutrition.ts      所有计算：营养、热量自检、MET、BMR、自适应 TDEE、碳循环
src/lib/store.ts          数据读写（Supabase / 演示模式 localStorage）
src/lib/defaults.ts       通用的默认值（个人数据在设置页填，存数据库）
src/components/           今天、确认卡片、食物库、趋势、设置
```
